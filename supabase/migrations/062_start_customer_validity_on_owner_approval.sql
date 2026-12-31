-- GIFTORA 062: start new customer challenge only after the first successful owner approval.
-- Keep existing customer journeys and all historical rows untouched.
-- Owner reward dates and each customer's validity_days remain separate.

CREATE OR REPLACE FUNCTION public.giftora_request_visit(
  p_business_id uuid, p_customer_name text, p_customer_phone text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_id uuid;
  customer_row_id uuid;
  clean_phone text;
  business_day date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  clean_phone := regexp_replace(COALESCE(p_customer_phone, ''), '[^0-9]', '', 'g');

  IF NOT EXISTS (
    SELECT 1 FROM public.businesses
    WHERE id = p_business_id AND COALESCE(account_status, 'active') = 'active'
  ) THEN
    RAISE EXCEPTION 'Business not found or inactive';
  END IF;

  IF char_length(trim(COALESCE(p_customer_name, ''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Please enter a valid name';
  END IF;

  IF char_length(clean_phone) NOT BETWEEN 10 AND 15 THEN
    RAISE EXCEPTION 'Please enter a valid phone number';
  END IF;

  -- If the business has active rewards configured, at least one must be in its
  -- India-local offer window before a new QR request can be created.
  IF EXISTS (
    SELECT 1 FROM public.rewards r
    WHERE r.business_id = p_business_id AND r.active = true
  ) AND NOT EXISTS (
    SELECT 1 FROM public.rewards r
    WHERE r.business_id = p_business_id AND r.active = true
      AND (r.start_date IS NULL OR r.start_date <= business_day)
      AND (r.end_date IS NULL OR r.end_date >= business_day)
  ) THEN
    RAISE EXCEPTION 'Reward offer is not currently valid';
  END IF;

  -- Preserve the existing per-business flood guard (120 requests / 10 minutes).
  PERFORM pg_advisory_xact_lock(
    hashtextextended('giftora_visit_rate:' || p_business_id::text, 0)
  );

  IF (
    SELECT count(*) FROM public.pending_visits pv
    WHERE pv.business_id = p_business_id
      AND pv.created_at >= now() - interval '10 minutes'
  ) >= 120 THEN
    RAISE EXCEPTION 'Is business par abhi bahut requests aa rahi hain. Kripya 10 minute baad dobara try karein.';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_business_id::text || ':' || clean_phone, 0)
  );

  SELECT pv.id INTO new_id
  FROM public.pending_visits pv
  WHERE pv.business_id = p_business_id
    AND pv.status = 'pending'
    AND regexp_replace(COALESCE(pv.customer_phone, ''), '[^0-9]', '', 'g') = clean_phone
  ORDER BY pv.created_at ASC
  LIMIT 1;

  IF new_id IS NOT NULL THEN
    RETURN new_id;
  END IF;

  SELECT c.id INTO customer_row_id
  FROM public.customers c
  WHERE c.business_id = p_business_id
    AND regexp_replace(COALESCE(c.phone, ''), '[^0-9]', '', 'g') = clean_phone
  ORDER BY c.created_at ASC
  LIMIT 1;

  IF customer_row_id IS NULL THEN
    INSERT INTO public.customers(business_id, name, phone)
    VALUES (p_business_id, trim(p_customer_name), trim(p_customer_phone))
    RETURNING id INTO customer_row_id;
  END IF;

  -- Intentionally do not create or reset customer_reward_journeys here.
  -- A QR scan/request is not the start of a customer's validity period.
  INSERT INTO public.pending_visits(business_id, customer_name, customer_phone)
  VALUES (p_business_id, trim(p_customer_name), trim(p_customer_phone))
  RETURNING id INTO new_id;

  RETURN new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_request_visit(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_request_visit(uuid,text,text) TO anon, authenticated;


CREATE OR REPLACE FUNCTION public.giftora_process_pending_visit(
  p_pending_id uuid, p_approve boolean, p_bill_amount numeric DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pending_row public.pending_visits%ROWTYPE;
  customer_row_id uuid;
  minimum_bill numeric(10,2);
  reward_days integer;
  business_day date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  SELECT pv.* INTO pending_row
  FROM public.pending_visits pv
  JOIN public.businesses b ON b.id = pv.business_id
  WHERE pv.id = p_pending_id
    AND b.owner_id = auth.uid()
    AND pv.status = 'pending'
  FOR UPDATE OF pv;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending visit not found or not authorized';
  END IF;

  IF p_approve THEN
    -- Re-check offer dates at approval time; a request made before expiry
    -- must not become a visit after the owner's offer has expired.
    IF EXISTS (
      SELECT 1 FROM public.rewards r
      WHERE r.business_id = pending_row.business_id AND r.active = true
    ) AND NOT EXISTS (
      SELECT 1 FROM public.rewards r
      WHERE r.business_id = pending_row.business_id AND r.active = true
        AND (r.start_date IS NULL OR r.start_date <= business_day)
        AND (r.end_date IS NULL OR r.end_date >= business_day)
    ) THEN
      RAISE EXCEPTION 'Reward offer is not currently valid';
    END IF;

    IF p_bill_amount IS NULL OR p_bill_amount < 0 THEN
      RAISE EXCEPTION 'Bill amount must be zero or greater';
    END IF;

    SELECT COALESCE(b.minimum_bill_amount, 0) INTO minimum_bill
    FROM public.businesses b
    WHERE b.id = pending_row.business_id;

    IF p_bill_amount > 0 AND p_bill_amount < minimum_bill THEN
      RAISE EXCEPTION 'Minimum bill amount is ₹%', minimum_bill;
    END IF;

    SELECT c.id INTO customer_row_id
    FROM public.customers c
    WHERE c.business_id = pending_row.business_id
      AND regexp_replace(c.phone, '[^0-9]', '', 'g') =
          regexp_replace(pending_row.customer_phone, '[^0-9]', '', 'g')
    ORDER BY c.created_at ASC
    LIMIT 1;

    IF customer_row_id IS NULL THEN
      INSERT INTO public.customers(business_id, name, phone)
      VALUES (pending_row.business_id, pending_row.customer_name, pending_row.customer_phone)
      RETURNING id INTO customer_row_id;
    END IF;

    SELECT COALESCE((
      SELECT r.validity_days
      FROM public.rewards r
      WHERE r.business_id = pending_row.business_id
        AND r.active = true
        AND (r.start_date IS NULL OR r.start_date <= business_day)
        AND (r.end_date IS NULL OR r.end_date >= business_day)
      ORDER BY r.visits_required ASC
      LIMIT 1
    ), 15) INTO reward_days;

    -- Create the journey only at the first successful approval.
    -- Existing journey rows (including historical/expired rows) are not updated.
    INSERT INTO public.customer_reward_journeys(
      business_id, customer_id, started_at, expires_at, visits_at_start, validity_days
    )
    SELECT
      pending_row.business_id,
      customer_row_id,
      now(),
      now() + make_interval(days => reward_days),
      (SELECT count(*) FROM public.visits v
       WHERE v.business_id = pending_row.business_id AND v.customer_id = customer_row_id),
      reward_days
    WHERE NOT EXISTS (
      SELECT 1 FROM public.customer_reward_journeys j
      WHERE j.business_id = pending_row.business_id AND j.customer_id = customer_row_id
    )
    ON CONFLICT (business_id, customer_id) DO NOTHING;

    INSERT INTO public.visits(business_id, customer_id, visit_date, bill_amount)
    VALUES (
      pending_row.business_id,
      customer_row_id,
      (now() AT TIME ZONE 'Asia/Kolkata')::date,
      p_bill_amount
    );

    UPDATE public.pending_visits
    SET status = 'approved', processed_at = now(), bill_amount = p_bill_amount
    WHERE id = p_pending_id;
  ELSE
    UPDATE public.pending_visits
    SET status = 'rejected', processed_at = now()
    WHERE id = p_pending_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_process_pending_visit(uuid,boolean,numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_process_pending_visit(uuid,boolean,numeric) TO authenticated;
