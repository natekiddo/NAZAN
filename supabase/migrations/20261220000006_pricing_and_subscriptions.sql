-- ==============================================================================
-- PROJECTHUB - PRICING, SUBSCRIPTIONS & PAYMENTS
-- Free: 1-2 members | Small: 3-5 | Medium: 6-10 | Large: 11+ (per member)
-- Writes to plan_tiers / workspace_subscriptions / payments happen ONLY through the
-- service role (server). No INSERT/UPDATE policies exist for normal users.
-- ==============================================================================

-- 1. PLAN TIERS (editable prices live here, not in code)
CREATE TABLE IF NOT EXISTS public.plan_tiers (
  code TEXT PRIMARY KEY CHECK (code IN ('free', 'team_small', 'team_medium', 'team_large')),
  name TEXT NOT NULL,
  min_members INTEGER NOT NULL CHECK (min_members >= 1),
  max_members INTEGER CHECK (max_members IS NULL OR max_members >= min_members),
  pricing_model TEXT NOT NULL CHECK (pricing_model IN ('free', 'flat', 'per_member')),
  price_etb NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (price_etb >= 0),
  price_usd NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (price_usd >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.plan_tiers (code, name, min_members, max_members, pricing_model, price_etb, price_usd, sort_order)
VALUES
  ('free',        'Free',        1,  2,    'free',       0,    0,  0),
  ('team_small',  'Team Small',  3,  5,    'flat',       2000, 15, 1),
  ('team_medium', 'Team Medium', 6,  10,   'flat',       3000, 20, 2),
  ('team_large',  'Team Large',  11, NULL, 'per_member', 300,  5,  3)
ON CONFLICT (code) DO NOTHING;

-- 2. WORKSPACE SUBSCRIPTIONS (one row per workspace)
CREATE TABLE IF NOT EXISTS public.workspace_subscriptions (
  workspace_id UUID PRIMARY KEY REFERENCES public.workspaces(id) ON DELETE CASCADE,
  tier_code TEXT NOT NULL REFERENCES public.plan_tiers(code),
  status TEXT NOT NULL CHECK (status IN ('active', 'cancelled', 'expired')),
  max_members INTEGER NOT NULL CHECK (max_members >= 1),
  currency TEXT NOT NULL CHECK (currency IN ('ETB', 'USD')),
  current_period_start TIMESTAMPTZ NOT NULL,
  current_period_end TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (current_period_end > current_period_start)
);

-- 3. PAYMENTS (one row per checkout attempt; tx_ref is the idempotency key)
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  tx_ref TEXT NOT NULL UNIQUE,
  tier_code TEXT NOT NULL REFERENCES public.plan_tiers(code),
  seats INTEGER NOT NULL CHECK (seats >= 1),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (currency IN ('ETB', 'USD')),
  provider TEXT NOT NULL DEFAULT 'chapa',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'success', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_payments_workspace ON public.payments (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_user ON public.payments (user_id);

-- 4. RLS: read-only for users, writes only via service role
ALTER TABLE public.plan_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read plan tiers" ON public.plan_tiers;
CREATE POLICY "Anyone can read plan tiers" ON public.plan_tiers
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Members can read their workspace subscription" ON public.workspace_subscriptions;
CREATE POLICY "Members can read their workspace subscription" ON public.workspace_subscriptions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members m
      WHERE m.workspace_id = workspace_subscriptions.workspace_id AND m.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = workspace_subscriptions.workspace_id AND w.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Owners can read their workspace payments" ON public.payments;
CREATE POLICY "Owners can read their workspace payments" ON public.payments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = payments.workspace_id AND w.owner_id = auth.uid()
    )
  );

-- 5. LOCK workspaces.plan: only the service role (payment verification) may change it.
-- Without this, the existing "Owners can update workspaces" policy would let an owner
-- set plan = 'team' for free straight from the browser.
CREATE OR REPLACE FUNCTION public.protect_workspace_plan()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.plan IS DISTINCT FROM OLD.plan
     AND COALESCE(auth.role(), 'service_role') <> 'service_role' THEN
    RAISE EXCEPTION 'workspace plan can only be changed by the billing system';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_workspace_plan ON public.workspaces;
CREATE TRIGGER trg_protect_workspace_plan
  BEFORE UPDATE ON public.workspaces
  FOR EACH ROW EXECUTE FUNCTION public.protect_workspace_plan();

-- 6. MEMBER LIMIT enforced by the database (no race between "count" and "insert").
-- Limit = active, unexpired subscription's max_members, otherwise 2 (Free).
CREATE OR REPLACE FUNCTION public.workspace_member_limit(p_workspace_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    (SELECT s.max_members
       FROM public.workspace_subscriptions s
      WHERE s.workspace_id = p_workspace_id
        AND s.status = 'active'
        AND s.current_period_end > NOW()),
    2
  );
$$;

CREATE OR REPLACE FUNCTION public.enforce_workspace_member_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  current_count INTEGER;
  member_limit INTEGER;
BEGIN
  -- Serialize concurrent joins for the same workspace
  PERFORM pg_advisory_xact_lock(hashtext(NEW.workspace_id::text));

  SELECT COUNT(*) INTO current_count
    FROM public.workspace_members WHERE workspace_id = NEW.workspace_id;
  member_limit := public.workspace_member_limit(NEW.workspace_id);

  IF current_count >= member_limit THEN
    RAISE EXCEPTION 'MEMBER_LIMIT_REACHED: workspace allows % members', member_limit
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_workspace_member_limit ON public.workspace_members;
CREATE TRIGGER trg_enforce_workspace_member_limit
  BEFORE INSERT ON public.workspace_members
  FOR EACH ROW EXECUTE FUNCTION public.enforce_workspace_member_limit();

-- 7. ATOMIC, IDEMPOTENT ACTIVATION (called by the server after Chapa confirms payment).
-- Claims the payment (pending -> success) and activates/extends the subscription in ONE
-- transaction. Running it twice for the same tx_ref is a no-op.
CREATE OR REPLACE FUNCTION public.activate_payment(p_tx_ref TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pay public.payments%ROWTYPE;
  base_time TIMESTAMPTZ;
BEGIN
  UPDATE public.payments
     SET status = 'success', verified_at = NOW()
   WHERE tx_ref = p_tx_ref AND status = 'pending'
  RETURNING * INTO pay;

  IF NOT FOUND THEN
    RETURN 'noop';
  END IF;

  -- Renewing early extends from the current end date instead of wasting paid days.
  SELECT GREATEST(NOW(), COALESCE(
    (SELECT s.current_period_end FROM public.workspace_subscriptions s
      WHERE s.workspace_id = pay.workspace_id AND s.status = 'active'), NOW()))
    INTO base_time;

  INSERT INTO public.workspace_subscriptions
    (workspace_id, tier_code, status, max_members, currency, current_period_start, current_period_end)
  VALUES
    (pay.workspace_id, pay.tier_code, 'active', pay.seats, pay.currency, NOW(), base_time + INTERVAL '30 days')
  ON CONFLICT (workspace_id) DO UPDATE SET
    tier_code = EXCLUDED.tier_code,
    status = 'active',
    max_members = EXCLUDED.max_members,
    currency = EXCLUDED.currency,
    current_period_start = NOW(),
    current_period_end = EXCLUDED.current_period_end,
    updated_at = NOW();

  UPDATE public.workspaces SET plan = 'team', updated_at = NOW() WHERE id = pay.workspace_id;

  INSERT INTO public.workspace_audit_logs (workspace_id, actor_id, action, details)
  VALUES (pay.workspace_id, pay.user_id, 'subscription_activated',
          jsonb_build_object('tier', pay.tier_code, 'seats', pay.seats,
                             'amount', pay.amount, 'currency', pay.currency, 'tx_ref', pay.tx_ref));

  RETURN 'activated';
END;
$$;

REVOKE ALL ON FUNCTION public.activate_payment(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_payment(TEXT) TO service_role;
