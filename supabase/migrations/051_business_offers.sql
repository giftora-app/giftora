-- GIFTORA 051: business-scoped owner offer management.
BEGIN;
CREATE TABLE IF NOT EXISTS public.business_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  offer_name text NOT NULL CHECK (char_length(btrim(offer_name)) BETWEEN 2 AND 100),
  description text,
  offer_type text NOT NULL DEFAULT 'Special Offer',
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  end_date date NOT NULL DEFAULT CURRENT_DATE,
  terms_conditions text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_offers_date_check CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS business_offers_business_dates_idx
  ON public.business_offers (business_id, start_date, end_date);
ALTER TABLE public.business_offers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owners view own business offers" ON public.business_offers;
CREATE POLICY "Owners view own business offers"
  ON public.business_offers FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_offers.business_id
      AND b.owner_id = auth.uid()
      AND COALESCE(b.account_status, 'active') = 'active'
  ));
DROP POLICY IF EXISTS "Owners create own business offers" ON public.business_offers;
CREATE POLICY "Owners create own business offers"
  ON public.business_offers FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_offers.business_id
      AND b.owner_id = auth.uid()
      AND COALESCE(b.account_status, 'active') = 'active'
  ));
DROP POLICY IF EXISTS "Owners update own business offers" ON public.business_offers;
CREATE POLICY "Owners update own business offers"
  ON public.business_offers FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_offers.business_id
      AND b.owner_id = auth.uid()
      AND COALESCE(b.account_status, 'active') = 'active'
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_offers.business_id
      AND b.owner_id = auth.uid()
      AND COALESCE(b.account_status, 'active') = 'active'
  ));
DROP POLICY IF EXISTS "Owners delete own business offers" ON public.business_offers;
CREATE POLICY "Owners delete own business offers"
  ON public.business_offers FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_offers.business_id
      AND b.owner_id = auth.uid()
      AND COALESCE(b.account_status, 'active') = 'active'
  ));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.business_offers TO authenticated;
COMMIT;
