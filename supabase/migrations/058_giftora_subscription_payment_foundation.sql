-- Giftora subscription and payment foundation (additive; existing loyalty flows are untouched).
-- New businesses receive a 3-day trial. Existing businesses are not modified.

CREATE TABLE IF NOT EXISTS public.giftora_subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_name text NOT NULL,
  business_category text,
  duration_days integer NOT NULL CHECK (duration_days >= 0),
  price_inr numeric(10,2) NOT NULL CHECK (price_inr >= 0),
  is_lifetime boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT giftora_plan_duration_check CHECK (
    (is_lifetime AND duration_days = 0) OR (NOT is_lifetime AND duration_days > 0)
  )
);

CREATE TABLE IF NOT EXISTS public.giftora_business_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  plan_id uuid REFERENCES public.giftora_subscription_plans(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'trial'
    CHECK (status IN ('trial','active','expired','suspended','free')),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  is_lifetime boolean NOT NULL DEFAULT false,
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT giftora_subscription_lifetime_check CHECK (NOT is_lifetime OR ends_at IS NULL)
);
CREATE INDEX IF NOT EXISTS giftora_business_subscriptions_business_idx
  ON public.giftora_business_subscriptions(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS giftora_business_subscriptions_status_idx
  ON public.giftora_business_subscriptions(status, ends_at);

CREATE TABLE IF NOT EXISTS public.giftora_subscription_payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  plan_id uuid REFERENCES public.giftora_subscription_plans(id) ON DELETE SET NULL,
  amount_inr numeric(10,2) NOT NULL CHECK (amount_inr > 0),
  duration_days integer NOT NULL CHECK (duration_days > 0),
  payment_method text NOT NULL DEFAULT 'upi_manual'
    CHECK (payment_method IN ('upi_manual','bank_transfer','cash')),
  transaction_reference text,
  proof_path text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected')),
  owner_note text,
  admin_note text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS giftora_payment_requests_status_idx
  ON public.giftora_subscription_payment_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS giftora_payment_requests_business_idx
  ON public.giftora_subscription_payment_requests(business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.giftora_platform_payment_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  upi_id text,
  payee_name text,
  instructions text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.giftora_subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.giftora_business_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.giftora_subscription_payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.giftora_platform_payment_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Giftora plans visible to signed-in owners" ON public.giftora_subscription_plans;
CREATE POLICY "Giftora plans visible to signed-in owners"
ON public.giftora_subscription_plans FOR SELECT TO authenticated
USING (is_active OR public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Giftora admin manages plans" ON public.giftora_subscription_plans;
CREATE POLICY "Giftora admin manages plans"
ON public.giftora_subscription_plans FOR ALL TO authenticated
USING (public.is_giftora_master_admin())
WITH CHECK (public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Giftora owners view own subscription" ON public.giftora_business_subscriptions;
CREATE POLICY "Giftora owners view own subscription"
ON public.giftora_business_subscriptions FOR SELECT TO authenticated
USING (
  public.is_giftora_master_admin()
  OR EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = business_id AND b.owner_id = auth.uid())
);

DROP POLICY IF EXISTS "Giftora admin manages subscriptions" ON public.giftora_business_subscriptions;
CREATE POLICY "Giftora admin manages subscriptions"
ON public.giftora_business_subscriptions FOR ALL TO authenticated
USING (public.is_giftora_master_admin())
WITH CHECK (public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Giftora owners create own payment requests" ON public.giftora_subscription_payment_requests;
CREATE POLICY "Giftora owners create own payment requests"
ON public.giftora_subscription_payment_requests FOR INSERT TO authenticated
WITH CHECK (
  status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL
  AND EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = business_id AND b.owner_id = auth.uid())
);

DROP POLICY IF EXISTS "Giftora owners view own payment requests" ON public.giftora_subscription_payment_requests;
CREATE POLICY "Giftora owners view own payment requests"
ON public.giftora_subscription_payment_requests FOR SELECT TO authenticated
USING (
  public.is_giftora_master_admin()
  OR EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = business_id AND b.owner_id = auth.uid())
);

DROP POLICY IF EXISTS "Giftora admin manages payment requests" ON public.giftora_subscription_payment_requests;
CREATE POLICY "Giftora admin manages payment requests"
ON public.giftora_subscription_payment_requests FOR ALL TO authenticated
USING (public.is_giftora_master_admin())
WITH CHECK (public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Giftora admin manages payment settings" ON public.giftora_platform_payment_settings;
CREATE POLICY "Giftora admin manages payment settings"
ON public.giftora_platform_payment_settings FOR ALL TO authenticated
USING (public.is_giftora_master_admin())
WITH CHECK (public.is_giftora_master_admin());

REVOKE ALL ON public.giftora_subscription_plans FROM PUBLIC, anon;
REVOKE ALL ON public.giftora_business_subscriptions FROM PUBLIC, anon;
REVOKE ALL ON public.giftora_subscription_payment_requests FROM PUBLIC, anon;
REVOKE ALL ON public.giftora_platform_payment_settings FROM PUBLIC, anon;
GRANT SELECT ON public.giftora_subscription_plans TO authenticated;
GRANT SELECT ON public.giftora_business_subscriptions TO authenticated;
GRANT SELECT, INSERT ON public.giftora_subscription_payment_requests TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.giftora_platform_payment_settings TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.giftora_subscription_plans TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.giftora_business_subscriptions TO authenticated;

CREATE OR REPLACE FUNCTION public.giftora_start_business_trial()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.giftora_business_subscriptions (
    business_id, status, starts_at, ends_at, trial_started_at, trial_ends_at
  )
  VALUES (
    NEW.id, 'trial', now(), now() + interval '3 days', now(), now() + interval '3 days'
  )
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS giftora_business_trial_on_create ON public.businesses;
CREATE TRIGGER giftora_business_trial_on_create
AFTER INSERT ON public.businesses
FOR EACH ROW EXECUTE FUNCTION public.giftora_start_business_trial();

REVOKE ALL ON FUNCTION public.giftora_start_business_trial() FROM PUBLIC, anon, authenticated;
