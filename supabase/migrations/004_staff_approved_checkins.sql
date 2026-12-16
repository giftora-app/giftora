-- GIFTORA secure staff-approved customer check-in
CREATE TABLE IF NOT EXISTS public.pending_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_name text NOT NULL CHECK (char_length(trim(customer_name)) BETWEEN 2 AND 80),
  customer_phone text NOT NULL CHECK (char_length(regexp_replace(customer_phone, '[^0-9]', '', 'g')) BETWEEN 10 AND 15),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
CREATE INDEX IF NOT EXISTS pending_visits_business_status_idx
  ON public.pending_visits(business_id, status, created_at DESC);
ALTER TABLE public.pending_visits ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.pending_visits TO authenticated;

DROP POLICY IF EXISTS "Owners view their pending checkins" ON public.pending_visits;
CREATE POLICY "Owners view their pending checkins"
ON public.pending_visits FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = business_id AND b.owner_id = auth.uid()));

CREATE OR REPLACE FUNCTION public.giftora_public_business(p_business_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object('id', b.id, 'business_name', b.business_name, 'logo_url', b.logo_url)
  FROM public.businesses b WHERE b.id = p_business_id
    AND COALESCE(b.account_status, 'active') = 'active';
$$;
GRANT EXECUTE ON FUNCTION public.giftora_public_business(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.giftora_request_visit(
  p_business_id uuid, p_customer_name text, p_customer_phone text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE new_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = p_business_id AND COALESCE(account_status, 'active') = 'active') THEN
    RAISE EXCEPTION 'Business not found or inactive';
  END IF;
  IF char_length(trim(COALESCE(p_customer_name,''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Please enter a valid name';
  END IF;
  IF char_length(regexp_replace(COALESCE(p_customer_phone,''), '[^0-9]', '', 'g')) NOT BETWEEN 10 AND 15 THEN
    RAISE EXCEPTION 'Please enter a valid phone number';
  END IF;
  INSERT INTO public.pending_visits(business_id, customer_name, customer_phone)
  VALUES (p_business_id, trim(p_customer_name), trim(p_customer_phone))
  RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.giftora_request_visit(uuid,text,text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.giftora_process_pending_visit(p_pending_id uuid, p_approve boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE pending_row public.pending_visits%ROWTYPE;
DECLARE customer_row_id uuid;
BEGIN
  SELECT pv.* INTO pending_row
  FROM public.pending_visits pv
  JOIN public.businesses b ON b.id = pv.business_id
  WHERE pv.id = p_pending_id AND b.owner_id = auth.uid()
    AND pv.status = 'pending'
  FOR UPDATE OF pv;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pending visit not found or not authorized'; END IF;

  IF p_approve THEN
    SELECT c.id INTO customer_row_id
    FROM public.customers c
    WHERE c.business_id = pending_row.business_id
      AND regexp_replace(c.phone, '[^0-9]', '', 'g') =
          regexp_replace(pending_row.customer_phone, '[^0-9]', '', 'g')
    ORDER BY c.created_at ASC LIMIT 1;

    IF customer_row_id IS NULL THEN
      INSERT INTO public.customers(business_id, name, phone)
      VALUES (pending_row.business_id, pending_row.customer_name, pending_row.customer_phone)
      RETURNING id INTO customer_row_id;
    END IF;

    INSERT INTO public.visits(business_id, customer_id, visit_date)
    VALUES (pending_row.business_id, customer_row_id, CURRENT_DATE);
    UPDATE public.pending_visits SET status = 'approved', processed_at = now() WHERE id = p_pending_id;
  ELSE
    UPDATE public.pending_visits SET status = 'rejected', processed_at = now() WHERE id = p_pending_id;
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.giftora_process_pending_visit(uuid,boolean) TO authenticated;
