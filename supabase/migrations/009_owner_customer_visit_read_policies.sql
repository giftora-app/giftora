-- GIFTORA: let each business owner read only their own customers, visits and redemptions.
-- This fixes owner dashboard counts returning zero when RLS hides business rows.

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_redemptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners can view their business customers" ON public.customers;
CREATE POLICY "Owners can view their business customers"
ON public.customers FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = customers.business_id AND b.owner_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Owners can view their business visits" ON public.visits;
CREATE POLICY "Owners can view their business visits"
ON public.visits FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = visits.business_id AND b.owner_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Owners can view their business reward redemptions" ON public.reward_redemptions;
CREATE POLICY "Owners can view their business reward redemptions"
ON public.reward_redemptions FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = reward_redemptions.business_id AND b.owner_id = auth.uid()
  )
);
