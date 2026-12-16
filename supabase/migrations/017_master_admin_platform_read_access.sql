-- GIFTORA: allow Master Admin to view platform-wide usage totals.
-- This is a narrow replacement for the read-only part of migration 002.
-- It does NOT create subscription/payment tables or enable billing.

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_redemptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Master admin can read all customers" ON public.customers;
CREATE POLICY "Master admin can read all customers"
ON public.customers
FOR SELECT
TO authenticated
USING (public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Master admin can read all visits" ON public.visits;
CREATE POLICY "Master admin can read all visits"
ON public.visits
FOR SELECT
TO authenticated
USING (public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Master admin can read all reward redemptions" ON public.reward_redemptions;
CREATE POLICY "Master admin can read all reward redemptions"
ON public.reward_redemptions
FOR SELECT
TO authenticated
USING (public.is_giftora_master_admin());
