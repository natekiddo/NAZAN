'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, CheckCircle2, Loader2, Users } from 'lucide-react';
import {
  BillingOverview,
  startCheckoutAction,
  confirmPaymentAction,
} from '@/lib/actions/billing';
import { Currency, PlanTier, amountFor, formatMoney, seatsForTier } from '@/lib/billing/pricing';

interface Props {
  workspaceId: string;
  workspaceName: string;
  isOwner: boolean;
  overview: BillingOverview;
  txRef?: string;
}

function rangeLabel(t: PlanTier) {
  if (t.max_members === null) return `${t.min_members}+ members`;
  return t.min_members === t.max_members ? `${t.min_members} member` : `${t.min_members}-${t.max_members} members`;
}

export default function BillingView({ workspaceId, workspaceName, isOwner, overview, txRef }: Props) {
  const router = useRouter();
  const [currency, setCurrency] = useState<Currency>('ETB');
  const [busyTier, setBusyTier] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [seats, setSeats] = useState(Math.max(11, overview.memberCount));

  const { tiers, memberCount, subscription, isSubscriptionActive } = overview;
  const currentTier = isSubscriptionActive ? subscription!.tier_code : 'free';
  const limit = isSubscriptionActive ? subscription!.max_members : 2;

  // After Chapa redirects back: verify the payment on the server (retry a few times if still pending).
  useEffect(() => {
    if (!txRef) return;
    let cancelled = false;
    (async () => {
      setNotice('Confirming your payment…');
      for (let attempt = 0; attempt < 6 && !cancelled; attempt++) {
        const res = await confirmPaymentAction(txRef);
        if (res.status === 'activated' || res.status === 'already_active') {
          setNotice('Payment confirmed. Your plan is active.');
          router.replace('/billing');
          router.refresh();
          return;
        }
        if (res.status === 'error') {
          setNotice(null);
          setError(res.error || 'Could not confirm the payment.');
          return;
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
      if (!cancelled) setNotice('Your payment is still being confirmed. Reload this page in a minute.');
    })();
    return () => { cancelled = true; };
  }, [txRef, router]);

  const buy = async (tier: PlanTier) => {
    setError(null);
    setBusyTier(tier.code);
    const res = await startCheckoutAction(workspaceId, tier.code, currency, tier.pricing_model === 'per_member' ? seats : undefined);
    if (res.success && res.checkoutUrl) {
      window.location.assign(res.checkoutUrl);
      return;
    }
    setError(res.error || 'Could not start checkout.');
    setBusyTier(null);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-2">
      <div>
        <h1 className="text-2xl font-extrabold">Plans &amp; Billing</h1>
        <p className="text-xs text-slate-500">{workspaceName}</p>
      </div>

      {notice && <div className="rounded-xl border border-indigo-300/40 bg-indigo-500/10 p-3 text-xs">{notice}</div>}
      {error && <div role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-xs text-red-500">{error}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 p-4 text-sm dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4" />
          <span><b>{memberCount}</b> / {limit} members</span>
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold dark:bg-slate-800">
            {tiers.find((t) => t.code === currentTier)?.name}
          </span>
        </div>
        {isSubscriptionActive ? (
          <span className="text-xs text-slate-500">
            Active until {new Date(subscription!.current_period_end).toLocaleDateString()} · paid plans are not auto-renewed
          </span>
        ) : subscription ? (
          <span className="text-xs text-amber-600">Your subscription has expired. Renew to add members.</span>
        ) : null}
      </div>

      <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold dark:bg-slate-800">
        {(['ETB', 'USD'] as Currency[]).map((c) => (
          <button key={c} onClick={() => setCurrency(c)} className={`rounded-lg px-3 py-1.5 ${currency === c ? 'bg-white shadow-xs dark:bg-slate-900' : ''}`}>
            {c === 'ETB' ? 'ETB (Birr)' : 'USD ($)'}
          </button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {tiers.map((tier) => {
          const isFree = tier.pricing_model === 'free';
          const isCurrent = tier.code === currentTier;
          const tooSmall = !isFree && seatsForTier(tier, tier.pricing_model === 'per_member' ? seats : memberCount) < memberCount;
          const total = isFree ? 0 : amountFor(tier, seatsForTier(tier, seats), currency);
          const unit = currency === 'ETB' ? tier.price_etb : tier.price_usd;
          return (
            <section key={tier.code} className={`flex flex-col rounded-2xl border p-4 ${tier.code === overview.recommendedTier ? 'border-indigo-500' : 'border-slate-200 dark:border-slate-800'}`}>
              <h2 className="font-bold">{tier.name}</h2>
              <p className="text-xs text-slate-500">{rangeLabel(tier)}</p>
              <p className="mt-3 text-2xl font-extrabold">
                {isFree ? 'Free' : formatMoney(unit, currency)}
                {!isFree && <span className="text-xs font-medium text-slate-500">{tier.pricing_model === 'per_member' ? ' / member / month' : ' / month'}</span>}
              </p>
              <ul className="mt-3 flex-1 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 shrink-0" /> Projects, tasks &amp; work sessions</li>
                {!isFree && <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 shrink-0" /> Team roles &amp; permissions</li>}
              </ul>

              {tier.pricing_model === 'per_member' && isOwner && (
                <label className="mt-3 block text-xs">
                  Members
                  <input type="number" min={tier.min_members} value={seats}
                    onChange={(e) => setSeats(Math.max(tier.min_members, Number(e.target.value) || tier.min_members))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700" />
                  <span className="text-slate-500">Total: {formatMoney(total, currency)} / month</span>
                </label>
              )}

              <div className="mt-4">
                {isFree ? (
                  <div className="text-xs text-slate-500">{isCurrent ? 'Current plan' : 'Used when no paid plan is active'}</div>
                ) : isCurrent ? (
                  isOwner ? <button onClick={() => buy(tier)} disabled={!!busyTier} className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white disabled:opacity-50">{busyTier === tier.code ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : 'Renew for 1 month'}</button>
                    : <div className="flex items-center gap-1 text-xs text-emerald-600"><CheckCircle2 className="h-4 w-4" /> Current plan</div>
                ) : !isOwner ? (
                  <div className="text-xs text-slate-500">Only the owner can change the plan</div>
                ) : tooSmall ? (
                  <div className="text-xs text-slate-500">Too small for your {memberCount} members</div>
                ) : (
                  <button onClick={() => buy(tier)} disabled={!!busyTier} className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white disabled:opacity-50">
                    {busyTier === tier.code ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : `Pay ${formatMoney(total, currency)}`}
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {isOwner && overview.payments.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-bold">Recent payments</h2>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <tbody>
                {overview.payments.map((p) => (
                  <tr key={p.id} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                    <td className="p-2.5">{new Date(p.created_at).toLocaleDateString()}</td>
                    <td className="p-2.5">{tiers.find((t) => t.code === p.tier_code)?.name}</td>
                    <td className="p-2.5">{formatMoney(p.amount, p.currency)}</td>
                    <td className="p-2.5 capitalize">{p.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
