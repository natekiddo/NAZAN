// Pure pricing logic. Prices are loaded from the `plan_tiers` table at runtime;
// DEFAULT_TIERS is only a fallback for when the table is not migrated yet.

export type Currency = 'ETB' | 'USD';
export type TierCode = 'free' | 'team_small' | 'team_medium' | 'team_large';

export interface PlanTier {
  code: TierCode;
  name: string;
  min_members: number;
  max_members: number | null; // null = unlimited
  pricing_model: 'free' | 'flat' | 'per_member';
  price_etb: number;
  price_usd: number;
  sort_order: number;
}

export const DEFAULT_TIERS: PlanTier[] = [
  { code: 'free',        name: 'Free',        min_members: 1,  max_members: 2,    pricing_model: 'free',       price_etb: 0,    price_usd: 0,  sort_order: 0 },
  { code: 'team_small',  name: 'Team Small',  min_members: 3,  max_members: 5,    pricing_model: 'flat',       price_etb: 2000, price_usd: 15, sort_order: 1 },
  { code: 'team_medium', name: 'Team Medium', min_members: 6,  max_members: 10,   pricing_model: 'flat',       price_etb: 3000, price_usd: 20, sort_order: 2 },
  { code: 'team_large',  name: 'Team Large',  min_members: 11, max_members: null, pricing_model: 'per_member', price_etb: 300,  price_usd: 5,  sort_order: 3 },
];

export const FREE_MEMBER_LIMIT = 2;
export const BILLING_PERIOD_DAYS = 30;

export function tierForMemberCount(tiers: PlanTier[], members: number): PlanTier {
  const n = Math.max(1, Math.floor(members));
  const sorted = [...tiers].sort((a, b) => a.sort_order - b.sort_order);
  return (
    sorted.find((t) => n >= t.min_members && (t.max_members === null || n <= t.max_members)) ||
    sorted[sorted.length - 1]
  );
}

/** Seats the workspace will be allowed after paying: tier cap, or the chosen seat count for per-member. */
export function seatsForTier(tier: PlanTier, requestedSeats: number): number {
  if (tier.pricing_model === 'per_member') {
    return Math.max(tier.min_members, Math.floor(requestedSeats));
  }
  return tier.max_members ?? tier.min_members;
}

/** Total amount for one billing period, in the given currency. Rounded to 2 decimals. */
export function amountFor(tier: PlanTier, seats: number, currency: Currency): number {
  const unit = currency === 'ETB' ? Number(tier.price_etb) : Number(tier.price_usd);
  const total = tier.pricing_model === 'per_member' ? unit * seats : unit;
  return Math.round(total * 100) / 100;
}

export function formatMoney(amount: number, currency: Currency): string {
  return currency === 'ETB'
    ? `${amount.toLocaleString('en-US')} ETB`
    : `$${amount.toLocaleString('en-US')}`;
}
