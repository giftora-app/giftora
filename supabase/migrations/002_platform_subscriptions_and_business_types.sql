-- GIFTORA: platform subscriptions, business categories and payment ledger
-- Run this migration in Supabase SQL Editor before enabling subscription/payment screens.

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS business_type text NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS subscription_plan text,
  ADD COLUMN IF NOT EXISTS subscription_start date,
  ADD COLUMN IF NOT EXISTS subscription_end date;

ALTER TABLE public.businesses
  DROP CONSTRAINT IF EXISTS businesses_business_type_check;
ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_business_type_check
  CHECK (business_type IN ('cafe', 'restaurant', 'salon', 'other'));

ALTER TABLE public.businesses
  DROP CONSTRAINT IF EXISTS businesses_account_status_check;
ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_account_status_check
  CHECK (account_status IN ('active', 'suspended', 'expired'));

CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_name text NOT NULL UNIQUE,
  duration_months integer NOT NULL CHECK (duration_months > 0),
  price_inr numeric(10,2) NOT NULL CHECK (price_inr >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.business_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  amount_inr numeric(10,2) NOT NULL CHECK (amount_inr > 0),
  currency text NOT NULL DEFAULT 'INR',
  payment_status text NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'successful', 'failed', 'refunded')),
  provider text,
  provider_payment_id text UNIQUE,
  period_start date,
  period_end date,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS businesses_business_type_idx ON public.businesses(business_type);
CREATE INDEX IF NOT EXISTS businesses_account_status_idx ON public.businesses(account_status);
CREATE INDEX IF NOT EXISTS business_payments_business_id_idx ON public.business_payments(business_id);
CREATE INDEX IF NOT EXISTS business_payments_status_idx ON public.business_payments(payment_status);

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view active plans" ON public.subscription_plans;
CREATE POLICY "Authenticated users can view active plans"
ON public.subscription_plans FOR SELECT TO authenticated
USING (is_active = true OR public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Master admin manages plans" ON public.subscription_plans;
CREATE POLICY "Master admin manages plans"
ON public.subscription_plans FOR ALL TO authenticated
USING (public.is_giftora_master_admin())
WITH CHECK (public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Owners and admin can view business payments" ON public.business_payments;
CREATE POLICY "Owners and admin can view business payments"
ON public.business_payments FOR SELECT TO authenticated
USING (
  public.is_giftora_master_admin()
  OR EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_id AND b.owner_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Master admin can manage business payments" ON public.business_payments;
CREATE POLICY "Master admin can manage business payments"
ON public.business_payments FOR ALL TO authenticated
USING (public.is_giftora_master_admin())
WITH CHECK (public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Master admin can read all customers" ON public.customers;
CREATE POLICY "Master admin can read all customers"
ON public.customers FOR SELECT TO authenticated
USING (public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Master admin can read all visits" ON public.visits;
CREATE POLICY "Master admin can read all visits"
ON public.visits FOR SELECT TO authenticated
USING (public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Master admin can read all reward redemptions" ON public.reward_redemptions;
CREATE POLICY "Master admin can read all reward redemptions"
ON public.reward_redemptions FOR SELECT TO authenticated
USING (public.is_giftora_master_admin());
