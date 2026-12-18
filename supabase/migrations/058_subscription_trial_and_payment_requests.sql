-- GIFTORA 058: additive subscription trial and manual payment-request foundation.
-- Existing businesses, visits, rewards and payment records are not modified or deleted.
BEGIN;

CREATE TABLE IF NOT EXISTS public.business_subscriptions (
  business_id uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started','trial','active','expired','free')),
  trial_days integer NOT NULL DEFAULT 3 CHECK (trial_days BETWEEN 0 AND 3650),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  price_inr numeric(10,2) NOT NULL DEFAULT 0 CHECK (price_inr >= 0),
  billing_cycle text NOT NULL DEFAULT 'monthly'
    CHECK (billing_cycle IN ('monthly','six_months','yearly','one_time','custom','free')),
  period_days integer CHECK (period_days IS NULL OR period_days BETWEEN 1 AND 3650),
  current_period_start timestamptz,
  current_period_end timestamptz,
  plan_id uuid REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.subscription_payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  amount_inr numeric(10,2) NOT NULL CHECK (amount_inr > 0),
  transaction_id text,
  screenshot_url text,
  owner_note text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected')),
  admin_note text,
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subscription_payment_requests_status_created_idx
  ON public.subscription_payment_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS subscription_payment_requests_business_idx
  ON public.subscription_payment_requests(business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.giftora_payment_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  upi_id text,
  qr_image_url text,
  instructions text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.business_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.giftora_payment_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners read own subscription" ON public.business_subscriptions;
CREATE POLICY "Owners read own subscription" ON public.business_subscriptions
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = business_id AND b.owner_id = auth.uid()));
DROP POLICY IF EXISTS "Master admin manages subscriptions" ON public.business_subscriptions;
CREATE POLICY "Master admin manages subscriptions" ON public.business_subscriptions
  FOR ALL TO authenticated USING (public.is_giftora_master_admin())
  WITH CHECK (public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Owners read own payment requests" ON public.subscription_payment_requests;
CREATE POLICY "Owners read own payment requests" ON public.subscription_payment_requests
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = business_id AND b.owner_id = auth.uid()));
DROP POLICY IF EXISTS "Owners submit own payment requests" ON public.subscription_payment_requests;
CREATE POLICY "Owners submit own payment requests" ON public.subscription_payment_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'pending' AND reviewed_at IS NULL AND reviewed_by IS NULL
    AND EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = business_id AND b.owner_id = auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.business_subscriptions s
      WHERE s.business_id = subscription_payment_requests.business_id
        AND s.price_inr = subscription_payment_requests.amount_inr
        AND s.price_inr > 0
        AND s.billing_cycle <> 'free'
    )
  );
DROP POLICY IF EXISTS "Master admin reviews payment requests" ON public.subscription_payment_requests;
CREATE POLICY "Master admin reviews payment requests" ON public.subscription_payment_requests
  FOR ALL TO authenticated USING (public.is_giftora_master_admin())
  WITH CHECK (public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Owners read payment instructions" ON public.giftora_payment_settings;
CREATE POLICY "Owners read payment instructions" ON public.giftora_payment_settings
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Master admin manages payment instructions" ON public.giftora_payment_settings;
CREATE POLICY "Master admin manages payment instructions" ON public.giftora_payment_settings
  FOR ALL TO authenticated USING (public.is_giftora_master_admin())
  WITH CHECK (public.is_giftora_master_admin());

GRANT SELECT ON public.business_subscriptions TO authenticated;
GRANT SELECT, INSERT ON public.subscription_payment_requests TO authenticated;
GRANT SELECT ON public.giftora_payment_settings TO authenticated;
GRANT ALL ON public.business_subscriptions TO authenticated;
GRANT ALL ON public.subscription_payment_requests TO authenticated;
GRANT ALL ON public.giftora_payment_settings TO authenticated;

COMMIT;
