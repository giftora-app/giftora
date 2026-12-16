-- GIFTORA 034: keep customer, visit and redemption management scoped to each business owner.
-- This migration removes the legacy Master Admin branch from broad ALL policies.
DROP POLICY IF EXISTS "Owners manage their customers" ON public.customers;
CREATE POLICY "Owners manage their customers"
ON public.customers FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.businesses b
  WHERE b.id = customers.business_id AND b.owner_id = auth.uid()
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.businesses b
  WHERE b.id = customers.business_id AND b.owner_id = auth.uid()
));

DROP POLICY IF EXISTS "Owners manage visits" ON public.visits;
DROP POLICY IF EXISTS "Owners manage their visits" ON public.visits;
CREATE POLICY "Owners manage visits"
ON public.visits FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.businesses b
  WHERE b.id = visits.business_id AND b.owner_id = auth.uid()
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.businesses b
  WHERE b.id = visits.business_id AND b.owner_id = auth.uid()
));

DROP POLICY IF EXISTS "Owners manage redemptions" ON public.reward_redemptions;
CREATE POLICY "Owners manage redemptions"
ON public.reward_redemptions FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.businesses b
  WHERE b.id = reward_redemptions.business_id AND b.owner_id = auth.uid()
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.businesses b
  WHERE b.id = reward_redemptions.business_id AND b.owner_id = auth.uid()
));
