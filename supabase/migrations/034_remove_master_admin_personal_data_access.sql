-- GIFTORA 034: remove Master Admin direct access to individual customer records.
-- Business owners retain full access only to records belonging to their own business.
-- Platform totals remain available through giftora_master_admin_platform_totals().

DROP POLICY IF EXISTS "Owners manage their customers" ON public.customers;
CREATE POLICY "Owners manage their customers"
ON public.customers
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = customers.business_id
      AND b.owner_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = customers.business_id
      AND b.owner_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Owners manage visits" ON public.visits;
CREATE POLICY "Owners manage visits"
ON public.visits
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = visits.business_id
      AND b.owner_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = visits.business_id
      AND b.owner_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Owners manage redemptions" ON public.reward_redemptions;
CREATE POLICY "Owners manage redemptions"
ON public.reward_redemptions
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = reward_redemptions.business_id
      AND b.owner_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = reward_redemptions.business_id
      AND b.owner_id = auth.uid()
  )
);
