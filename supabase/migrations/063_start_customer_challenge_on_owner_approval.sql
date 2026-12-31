-- GIFTORA 063: start each customer challenge only on the first successful Owner approval.
-- The Owner reward date window controls whether a new request/approval is allowed.
-- Customer validity_days controls the customer's own countdown after approval.
-- Existing customer journeys and visit/reward history are intentionally not backfilled.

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

  -- A configured reward must be inside its Owner-controlled date window to accept new QR requests.
  IF EXISTS (SELECT 1 FROM public.rewards WHERE business_id = p_business_id AND active = true)
     AND NOT EXISTS (
       SELECT 1 FROM public.rewards
       WHERE business_id = p_business_id AND active = true
         AND (start_date IS NULL OR start_date <= business_day)
         AND (end_date IS NULL OR end_date >= business_day)
     ) THEN
    RAISE EXCEPTION 'Reward offer is not currently valid. QR requests are closed.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_business_id::text || ':' || clean_phone, 0));

  SELECT pv.id INTO new_id
  FROM public.pending_visits pv
  WHERE pv.business_id = p_business_id AND pv.status = 'pending'
    AND regexp_replace(COALESCE(pv.customer_phone, ''), '[^0-9]', '', 'g') = clean_phone
  ORDER BY pv.created_at ASC LIMIT 1;
  IF new_id IS NOT NULL THEN RETURN new_id; END IF;

  SELECT c.id INTO customer_row_id
  FROM public.customers c
  WHERE c.business_id = p_business_id
    AND regexp_replace(COALESCE(c.phone, ''), '[^0-9]', '', 'g') = clean_phone
  ORDER BY c.created_at ASC LIMIT 1;

  IF customer_row_id IS NULL THEN
    INSERT INTO public.customers(business_id, name, phone)
    VALUES (p_business_id, trim(p_customer_name), trim(p_customer_phone))
    RETURNING id INTO customer_row_id;
  END IF;

  -- Deliberately do not create/reset customer_reward_journeys here.
  -- Scanning/requesting is not a successful visit; Owner approval starts the timer.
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
  business_day date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  challenge_days integer;
  visit_count integer;
BEGIN
  SELECT pv.* INTO pending_row
  FROM public.pending_visits pv
  JOIN public.businesses b ON b.id = pv.business_id
  WHERE pv.id = p_pending_id
    AND b.owner_id = auth.uid()
    AND COALESCE(b.account_status, 'active') = 'active'
    AND pv.status = 'pending'
  FOR UPDATE OF pv;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pending visit not found, business inactive, or not authorized'; END IF;

  IF p_approve THEN
    -- Recheck the Owner offer window at approval time, not only when QR was scanned.
    IF EXISTS (SELECT 1 FROM public.rewards WHERE business_id = pending_row.business_id AND active = true)
       AND NOT EXISTS (
         SELECT 1 FROM public.rewards
         WHERE business_id = pending_row.business_id AND active = true
           AND (start_date IS NULL OR start_date <= business_day)
           AND (end_date IS NULL OR end_date >= business_day)
       ) THEN
      RAISE EXCEPTION 'Reward offer has expired. This visit cannot be approved.';
    END IF;

    IF p_bill_amount IS NULL OR p_bill_amount < 0 THEN
      RAISE EXCEPTION 'Bill amount must be zero or greater';
    END IF;
    SELECT COALESCE(b.minimum_bill_amount, 0) INTO minimum_bill
    FROM public.businesses b WHERE b.id = pending_row.business_id;
    IF p_bill_amount > 0 AND p_bill_amount < minimum_bill THEN
      RAISE EXCEPTION 'Minimum bill amount is ₹%', minimum_bill;
    END IF;

    SELECT c.id INTO customer_row_id
    FROM public.customers c
    WHERE c.business_id = pending_row.business_id
      AND regexp_replace(COALESCE(c.phone, ''), '[^0-9]', '', 'g') =
          regexp_replace(COALESCE(pending_row.customer_phone, ''), '[^0-9]', '', 'g')
    ORDER BY c.created_at ASC LIMIT 1 FOR UPDATE;
    IF customer_row_id IS NULL THEN
      INSERT INTO public.customers(business_id, name, phone)
      VALUES (pending_row.business_id, pending_row.customer_name, pending_row.customer_phone)
      RETURNING id INTO customer_row_id;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended(pending_row.business_id::text || ':' || customer_row_id::text, 0));

    SELECT count(*)::integer INTO visit_count
    FROM public.visits
    WHERE business_id = pending_row.business_id AND customer_id = customer_row_id;

    SELECT COALESCE((
      SELECT r.validity_days FROM public.rewards r
      WHERE r.business_id = pending_row.business_id AND r.active = true
        AND (r.start_date IS NULL OR r.start_date <= business_day)
        AND (r.end_date IS NULL OR r.end_date >= business_day)
      ORDER BY r.visits_required ASC LIMIT 1
    ), 15) INTO challenge_days;

    -- Start on the first approved visit; keep an unexpired existing challenge unchanged.
    INSERT INTO public.customer_reward_journeys(
      business_id, customer_id, started_at, expires_at, visits_at_start, validity_days
    ) VALUES (
      pending_row.business_id, customer_row_id, now(),
      now() + make_interval(days => challenge_days), visit_count, challenge_days
    )
    ON CONFLICT (business_id, customer_id) DO UPDATE
      SET started_at = EXCLUDED.started_at,
          expires_at = EXCLUDED.expires_at,
          visits_at_start = EXCLUDED.visits_at_start,
          validity_days = EXCLUDED.validity_days
      WHERE public.customer_reward_journeys.expires_at <= now();

    INSERT INTO public.visits(business_id, customer_id, visit_date, bill_amount)
    VALUES (pending_row.business_id, customer_row_id, (now() AT TIME ZONE 'Asia/Kolkata')::date, p_bill_amount);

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
