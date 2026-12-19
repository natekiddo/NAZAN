import { createAdminClient } from '@/lib/supabase/admin';
import { verifyChapaTransaction, isSandboxMode } from '@/lib/payments/chapa';
import { DEFAULT_TIERS, PlanTier } from './pricing';

export async function loadTiers(db: { from: (t: string) => any }): Promise<PlanTier[]> {
  try {
    const { data, error } = await db.from('plan_tiers').select('*').order('sort_order');
    if (error || !data?.length) return DEFAULT_TIERS;
    return (data as any[]).map((t) => ({
      ...t,
      price_etb: Number(t.price_etb),
      price_usd: Number(t.price_usd),
    })) as PlanTier[];
  } catch {
    return DEFAULT_TIERS;
  }
}

export type ActivationResult =
  | { status: 'activated' | 'already_active' }
  | { status: 'pending' }            // payment not confirmed (yet)
  | { status: 'error'; error: string };

/**
 * Verifies a payment with Chapa and activates the subscription.
 * Safe to call many times (webhook retries, return-page reloads): activation is idempotent.
 */
export async function activatePaymentByTxRef(txRef: string): Promise<ActivationResult> {
  const admin = createAdminClient();
  if (!admin) return { status: 'error', error: 'Server billing key is not configured' };

  const { data: payment } = await admin
    .from('payments')
    .select('tx_ref, status, amount, currency')
    .eq('tx_ref', txRef)
    .maybeSingle();

  if (!payment) return { status: 'error', error: 'Unknown payment reference' };
  if (payment.status === 'success') return { status: 'already_active' };

  const verified = await verifyChapaTransaction(txRef);
  if (!verified.paid) return { status: 'pending' };

  // The amount/currency Chapa reports must match what we asked for (skipped in dev sandbox only).
  if (!isSandboxMode()) {
    const amountOk = verified.amount !== undefined && Math.abs(verified.amount - Number(payment.amount)) < 0.01;
    const currencyOk = verified.currency?.toUpperCase() === String(payment.currency).toUpperCase();
    if (!amountOk || !currencyOk) {
      console.error('[billing] amount/currency mismatch', { txRef, verified, payment });
      return { status: 'error', error: 'Payment amount did not match' };
    }
  }

  const { data, error } = await admin.rpc('activate_payment', { p_tx_ref: txRef });
  if (error) {
    console.error('[billing] activate_payment failed', error);
    return { status: 'error', error: 'Could not activate subscription' };
  }
  return { status: data === 'activated' ? 'activated' : 'already_active' };
}
