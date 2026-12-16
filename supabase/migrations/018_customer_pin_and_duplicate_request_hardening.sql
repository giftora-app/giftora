-- GIFTORA security hardening: protect journey PIN checks and collapse duplicate pending QR requests.
-- Existing customers, visits, rewards and PIN hashes are preserved.

CREATE OR REPLACE FUNCTION public.giftora_customer_journey_status(
  p_business_id uuid, p_phone text, p_pin text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  digits text;
  c public.customers%ROWTYPE;
  cred public.customer_pin_credentials%ROWTYPE;
  attempts public.customer_pin_login_attempts%ROWTYPE;
  result jsonb;
  pin_valid boolean := false;
BEGIN
  digits := regexp_replace(COALESCE(p_phone,''),'[^0-9]','','g');
  IF char_length(digits) NOT BETWEEN 10 AND 15 OR p_pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Mobile number ya 4-digit PIN check karein';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.businesses
    WHERE id = p_business_id AND COALESCE(account_status,'active') = 'active'
  ) THEN
    RAISE EXCEPTION 'Business nahi mila';
  END IF;

  INSERT INTO public.customer_pin_login_attempts(business_id, phone_digits)
  VALUES (p_business_id, digits)
  ON CONFLICT (business_id, phone_digits) DO NOTHING;

  SELECT * INTO attempts
  FROM public.customer_pin_login_attempts
  WHERE business_id = p_business_id AND phone_digits = digits
  FOR UPDATE;

  IF attempts.locked_until IS NOT NULL AND attempts.locked_until > now() THEN
    RAISE EXCEPTION 'Bahut attempts ho gaye. 15 minute baad try karein.';
  END IF;

  SELECT * INTO c
  FROM public.customers
  WHERE business_id = p_business_id
    AND regexp_replace(COALESCE(phone,''),'[^0-9]','','g') = digits
  ORDER BY created_at ASC
  LIMIT 1;

  IF FOUND THEN
    SELECT * INTO cred
    FROM public.customer_pin_credentials
    WHERE customer_id = c.id;

    IF FOUND
       AND (cred.locked_until IS NULL OR cred.locked_until <= now())
       AND extensions.crypt(p_pin, cred.pin_hash) = cred.pin_hash THEN
      pin_valid := true;
    END IF;
  END IF;

  IF NOT pin_valid THEN
    UPDATE public.customer_pin_login_attempts
    SET failed_attempts = failed_attempts + 1,
        locked_until = CASE
          WHEN failed_attempts + 1 >= 5 THEN now() + interval '15 minutes'
          ELSE NULL
        END,
        updated_at = now()
    WHERE business_id = p_business_id AND phone_digits = digits;

    IF c.id IS NOT NULL AND cred.customer_id IS NOT NULL THEN
      UPDATE public.customer_pin_credentials
      SET failed_attempts = failed_attempts + 1,
          locked_until = CASE
            WHEN failed_attempts + 1 >= 5 THEN now() + interval '15 minutes'
            ELSE NULL
          END,
          updated_at = now()
      WHERE customer_id = c.id;
    END IF;

    RAISE EXCEPTION 'Mobile number ya PIN sahi nahi hai';
  END IF;

  UPDATE public.customer_pin_login_attempts
  SET failed_attempts = 0, locked_until = NULL, updated_at = now()
  WHERE business_id = p_business_id AND phone_digits = digits;

  UPDATE public.customer_pin_credentials
  SET failed_attempts = 0, locked_until = NULL, updated_at = now()
  WHERE customer_id = c.id;

  SELECT jsonb_build_object(
    'started_at', j.started_at,
    'expires_at', j.expires_at,
    'visits_at_start', j.visits_at_start,
    'validity_days', j.validity_days
  ) INTO result
  FROM public.customer_reward_journeys j
  WHERE j.business_id = p_business_id AND j.customer_id = c.id;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_customer_journey_status(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_customer_journey_status(uuid,text,text) TO anon, authenticated;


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
  challenge_days integer;
  visit_count integer;
BEGIN
  clean_phone := regexp_replace(COALESCE(p_customer_phone,''),'[^0-9]','','g');

  IF NOT EXISTS (
    SELECT 1 FROM public.businesses
    WHERE id = p_business_id AND COALESCE(account_status,'active') = 'active'
  ) THEN
    RAISE EXCEPTION 'Business not found or inactive';
  END IF;

  IF char_length(trim(COALESCE(p_customer_name,''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Please enter a valid name';
  END IF;

  IF char_length(clean_phone) NOT BETWEEN 10 AND 15 THEN
    RAISE EXCEPTION 'Please enter a valid phone number';
  END IF;

  -- Serialize requests for this business + phone so concurrent scans cannot create duplicate pending rows.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_business_id::text || ':' || clean_phone, 0));

  SELECT pv.id INTO new_id
  FROM public.pending_visits pv
  WHERE pv.business_id = p_business_id
    AND pv.status = 'pending'
    AND regexp_replace(COALESCE(pv.customer_phone,''),'[^0-9]','','g') = clean_phone
  ORDER BY pv.created_at ASC
  LIMIT 1;

  IF new_id IS NOT NULL THEN
    RETURN new_id;
  END IF;

  SELECT c.id INTO customer_row_id
  FROM public.customers c
  WHERE c.business_id = p_business_id
    AND regexp_replace(COALESCE(c.phone,''),'[^0-9]','','g') = clean_phone
  ORDER BY c.created_at ASC
  LIMIT 1;

  IF customer_row_id IS NULL THEN
    INSERT INTO public.customers(business_id,name,phone)
    VALUES(p_business_id,trim(p_customer_name),trim(p_customer_phone))
    RETURNING id INTO customer_row_id;
  END IF;

  SELECT count(*)::integer INTO visit_count
  FROM public.visits
  WHERE business_id = p_business_id AND customer_id = customer_row_id;

  SELECT COALESCE((
    SELECT r.validity_days
    FROM public.rewards r
    WHERE r.business_id = p_business_id AND r.active = true
    ORDER BY r.visits_required ASC
    LIMIT 1
  ),15) INTO challenge_days;

  INSERT INTO public.customer_reward_journeys(
    business_id,customer_id,started_at,expires_at,visits_at_start,validity_days
  )
  VALUES(
    p_business_id,customer_row_id,now(),
    now() + make_interval(days => challenge_days),
    visit_count,challenge_days
  )
  ON CONFLICT(business_id,customer_id) DO NOTHING;

  INSERT INTO public.pending_visits(business_id,customer_name,customer_phone)
  VALUES(p_business_id,trim(p_customer_name),trim(p_customer_phone))
  RETURNING id INTO new_id;

  RETURN new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_request_visit(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_request_visit(uuid,text,text) TO anon, authenticated;
