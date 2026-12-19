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
  upi_qr_url text,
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

DROP POLICY IF EXISTS "Giftora owners view payment settings" ON public.giftora_platform_payment_settings;
CREATE POLICY "Giftora owners view payment settings"
ON public.giftora_platform_payment_settings FOR SELECT TO authenticated
USING (true);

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


-- Payment approval is the only path that activates a paid subscription.
CREATE OR REPLACE FUNCTION public.giftora_admin_review_subscription_payment(
  p_request_id uuid,
  p_approve boolean,
  p_admin_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request public.giftora_subscription_payment_requests%ROWTYPE;
  v_subscription_id uuid;
BEGIN
  IF NOT public.is_giftora_master_admin() THEN
    RAISE EXCEPTION 'Master Admin access required';
  END IF;

  SELECT * INTO v_request
  FROM public.giftora_subscription_payment_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Payment request not found'; END IF;
  IF v_request.status <> 'pending' THEN RAISE EXCEPTION 'Payment request already reviewed'; END IF;

  IF p_approve THEN
    UPDATE public.giftora_business_subscriptions
    SET status = 'expired', updated_at = now()
    WHERE business_id = v_request.business_id
      AND status IN ('trial','active','free');

    INSERT INTO public.giftora_business_subscriptions (
      business_id, plan_id, status, starts_at, ends_at, is_lifetime, assigned_by, admin_note
    )
    VALUES (
      v_request.business_id, v_request.plan_id, 'active', now(),
      now() + make_interval(days => v_request.duration_days), false, auth.uid(),
      NULLIF(trim(coalesce(p_admin_note, '')), '')
    )
    RETURNING id INTO v_subscription_id;

    UPDATE public.giftora_subscription_payment_requests
    SET status = 'approved', admin_note = p_admin_note,
        reviewed_by = auth.uid(), reviewed_at = now()
    WHERE id = p_request_id;
  ELSE
    UPDATE public.giftora_subscription_payment_requests
    SET status = 'rejected', admin_note = p_admin_note,
        reviewed_by = auth.uid(), reviewed_at = now()
    WHERE id = p_request_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'status', CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
    'subscription_id', v_subscription_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.giftora_admin_assign_subscription(
  p_business_id uuid,
  p_duration_days integer,
  p_is_lifetime boolean DEFAULT false,
  p_status text DEFAULT 'active',
  p_admin_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_giftora_master_admin() THEN
    RAISE EXCEPTION 'Master Admin access required';
  END IF;
  IF p_status NOT IN ('active','free','suspended') THEN
    RAISE EXCEPTION 'Invalid subscription status';
  END IF;
  IF p_is_lifetime IS NOT TRUE AND (p_duration_days IS NULL OR p_duration_days < 1) THEN
    RAISE EXCEPTION 'Duration must be at least one day';
  END IF;

  UPDATE public.giftora_business_subscriptions
  SET status = 'expired', updated_at = now()
  WHERE business_id = p_business_id
    AND status IN ('trial','active','free');

  INSERT INTO public.giftora_business_subscriptions (
    business_id, status, starts_at, ends_at, is_lifetime, assigned_by, admin_note
  )
  VALUES (
    p_business_id, p_status, now(),
    CASE WHEN p_is_lifetime THEN NULL ELSE now() + make_interval(days => p_duration_days) END,
    p_is_lifetime, auth.uid(), NULLIF(trim(coalesce(p_admin_note, '')), '')
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_admin_review_subscription_payment(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.giftora_admin_assign_subscription(uuid, integer, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.giftora_admin_review_subscription_payment(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_admin_assign_subscription(uuid, integer, boolean, text, text) TO authenticated;


-- Prevent owners from editing request amount/duration to values outside an active admin-defined plan.
CREATE OR REPLACE FUNCTION public.giftora_validate_subscription_payment_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan public.giftora_subscription_plans%ROWTYPE;
  v_business_type text;
BEGIN
  IF NEW.plan_id IS NULL THEN
    RAISE EXCEPTION 'Please select an active Giftora plan';
  END IF;

  SELECT * INTO v_plan
  FROM public.giftora_subscription_plans
  WHERE id = NEW.plan_id AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected plan is not active';
  END IF;

  SELECT business_type INTO v_business_type
  FROM public.businesses
  WHERE id = NEW.business_id AND owner_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business access denied';
  END IF;

  IF v_plan.business_category IS NOT NULL
     AND v_plan.business_category <> v_business_type THEN
    RAISE EXCEPTION 'Selected plan is not available for this business category';
  END IF;

  IF v_plan.is_lifetime OR NEW.duration_days <> v_plan.duration_days
     OR NEW.amount_inr <> v_plan.price_inr THEN
    RAISE EXCEPTION 'Payment amount or duration does not match the selected plan';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS giftora_validate_payment_request ON public.giftora_subscription_payment_requests;
CREATE TRIGGER giftora_validate_payment_request
BEFORE INSERT ON public.giftora_subscription_payment_requests
FOR EACH ROW EXECUTE FUNCTION public.giftora_validate_subscription_payment_request();

REVOKE ALL ON FUNCTION public.giftora_validate_subscription_payment_request() FROM PUBLIC, anon, authenticated;
