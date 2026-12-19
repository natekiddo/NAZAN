'use server';

import { randomUUID } from 'crypto';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { initializeChapaCheckout } from '@/lib/payments/chapa';
import { getEffectivePermissions } from '@/lib/permissions';
import { loadTiers, activatePaymentByTxRef } from '@/lib/billing/subscriptions';
import {
  Currency,
  PlanTier,
  TierCode,
  amountFor,
  seatsForTier,
  tierForMemberCount,
} from '@/lib/billing/pricing';

export interface SubscriptionInfo {
  tier_code: TierCode;
  status: 'active' | 'cancelled' | 'expired';
  max_members: number;
  currency: Currency;
  current_period_end: string;
}

export interface PaymentRow {
  id: string;
  tx_ref: string;
  tier_code: TierCode;
  seats: number;
  amount: number;
  currency: Currency;
  status: 'pending' | 'success' | 'failed';
  created_at: string;
}

export interface BillingOverview {
  tiers: PlanTier[];
  memberCount: number;
  recommendedTier: TierCode;
  subscription: SubscriptionInfo | null;
  isSubscriptionActive: boolean;
  payments: PaymentRow[];
}

/** Read-only overview for the billing page. Runs as the signed-in user, so RLS applies. */
export async function getBillingOverview(workspaceId: string): Promise<BillingOverview> {
  const supabase = await createClient();
  const tiers = await loadTiers(supabase);

  const [{ count }, { data: sub }, { data: payments }] = await Promise.all([
    supabase.from('workspace_members').select('id', { count: 'exact', head: true }).eq('workspace_id', workspaceId),
    supabase.from('workspace_subscriptions').select('*').eq('workspace_id', workspaceId).maybeSingle(),
    supabase
      .from('payments')
      .select('id, tx_ref, tier_code, seats, amount, currency, status, created_at')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  const memberCount = count || 1;
  const subscription = (sub as SubscriptionInfo | null) ?? null;
  const isSubscriptionActive =
    !!subscription && subscription.status === 'active' && new Date(subscription.current_period_end) > new Date();

  return {
    tiers,
    memberCount,
    recommendedTier: tierForMemberCount(tiers, memberCount).code,
    subscription,
    isSubscriptionActive,
    payments: ((payments as any[]) || []).map((p) => ({ ...p, amount: Number(p.amount) })),
  };
}

/**
 * Starts a checkout. The plan is NOT changed here: it only changes after the payment is
 * confirmed with Chapa (webhook or return-page verification).
 * Price and seats are computed on the server; the client only picks a tier and currency.
 */
export async function startCheckoutAction(
  workspaceId: string,
  tierCode: TierCode,
  currency: Currency,
  requestedSeats?: number
): Promise<{ success: boolean; checkoutUrl?: string; error?: string }> {
  if (currency !== 'ETB' && currency !== 'USD') return { success: false, error: 'Unsupported currency' };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Please sign in first' };

  const admin = createAdminClient();
  if (!admin) return { success: false, error: 'Billing is not configured on the server' };

  const { data: member } = await supabase
    .from('workspace_members')
    .select('role, custom_permissions')
    .eq('workspace_id', workspaceId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (!member) return { success: false, error: 'You are not a member of this workspace' };
  if (!getEffectivePermissions(member.role, member.custom_permissions).can_manage_billing) {
    return { success: false, error: 'Only the workspace owner can manage billing' };
  }

  const tiers = await loadTiers(supabase);
  const tier = tiers.find((t) => t.code === tierCode);
  if (!tier || tier.pricing_model === 'free') return { success: false, error: 'Choose a paid plan' };

  const { count } = await supabase
    .from('workspace_members')
    .select('id', { count: 'exact', head: true })
    .eq('workspace_id', workspaceId);
  const memberCount = count || 1;

  const seats = seatsForTier(tier, requestedSeats ?? memberCount);
  if (seats < memberCount) {
    return { success: false, error: `This plan allows ${seats} members but you already have ${memberCount}. Pick a larger plan.` };
  }

  const amount = amountFor(tier, seats, currency);
  if (!(amount > 0)) return { success: false, error: 'This plan has no price set yet' };

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const txRef = `ph_${randomUUID()}`;

  const { error: insertErr } = await admin.from('payments').insert({
    workspace_id: workspaceId,
    user_id: user.id,
    tx_ref: txRef,
    tier_code: tier.code,
    seats,
    amount,
    currency,
    status: 'pending',
  });
  if (insertErr) {
    console.error('[billing] could not record payment', insertErr);
    return { success: false, error: 'Could not start checkout. Please try again.' };
  }

  const fullName = (user.user_metadata?.full_name as string | undefined) || 'ProjectHub User';
  const [firstName, ...rest] = fullName.split(' ');

  const res = await initializeChapaCheckout({
    amount,
    currency,
    email: user.email || '',
    firstName,
    lastName: rest.join(' ') || 'Owner',
    txRef,
    callbackUrl: `${appUrl}/api/billing/chapa/webhook`,
    returnUrl: `${appUrl}/billing?tx_ref=${encodeURIComponent(txRef)}`,
    title: 'ProjectHub',
    description: `${tier.name} - 1 month`,
  });

  if (res.error || !res.checkoutUrl) {
    await admin.from('payments').update({ status: 'failed' }).eq('tx_ref', txRef).eq('status', 'pending');
    return { success: false, error: res.error || 'Could not start checkout' };
  }

  // Dev sandbox only: the return URL has no tx_ref of its own, so add it.
  const checkoutUrl = res.isTestMode ? `${appUrl}/billing?tx_ref=${encodeURIComponent(txRef)}` : res.checkoutUrl;
  return { success: true, checkoutUrl };
}

/** Called from the billing page after Chapa redirects back. Verifies with Chapa, then activates. */
export async function confirmPaymentAction(
  txRef: string
): Promise<{ status: 'activated' | 'already_active' | 'pending' | 'error'; error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { status: 'error', error: 'Please sign in first' };

  // RLS only lets a workspace owner see this payment, so this also authorizes the caller.
  const { data: payment } = await supabase.from('payments').select('tx_ref').eq('tx_ref', txRef).maybeSingle();
  if (!payment) return { status: 'error', error: 'Payment not found' };

  const result = await activatePaymentByTxRef(txRef);
  if (result.status === 'activated' || result.status === 'already_active') {
    revalidatePath('/billing');
    revalidatePath('/workspace/members');
    revalidatePath('/dashboard');
  }
  return result.status === 'error' ? { status: 'error', error: result.error } : { status: result.status };
}
