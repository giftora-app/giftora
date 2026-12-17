-- GIFTORA 046: add a per-business emergency flood guard to public QR visit requests.
-- This is a database-level fallback guard, not per-IP protection.
-- It allows up to 120 requests per business in a rolling 10-minute window.
-- Existing same-phone pending-request deduplication and multiple genuine visits remain unchanged.

CREATE OR REPLACE FUNCTION public.giftora_request_visit(
  p_business_id uuid,
  p_customer_name text,
  p_customer_phone text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  new_id uuid;
  customer_row_id uuid;
  clean_phone text;
  challenge_days integer;
  visit_count integer;
  recent_request_count integer;
BEGIN
  clean_phone := regexp_replace(COALESCE(p_customer_phone,''),'[^0-9]','','g');

  IF NOT EXISTS (
    SELECT 1 FROM public.businesses
    WHERE id = p_business_id
      AND COALESCE(account_status,'active') = 'active'
  ) THEN
    RAISE EXCEPTION 'Business not found or inactive';
  END IF;

  IF char_length(trim(COALESCE(p_customer_name,''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Please enter a valid name';
  END IF;

  IF char_length(clean_phone) NOT BETWEEN 10 AND 15 THEN
    RAISE EXCEPTION 'Please enter a valid phone number';
  END IF;

  -- Serialize requests for this business so concurrent requests cannot bypass the cap.
  PERFORM pg_advisory_xact_lock(
    hashtextextended('giftora_visit_rate:' || p_business_id::text, 0)
  );

  SELECT count(*)::integer
    INTO recent_request_count
  FROM public.pending_visits pv
  WHERE pv.business_id = p_business_id
    AND pv.created_at >= now() - interval '10 minutes';

  IF recent_request_count >= 120 THEN
    RAISE EXCEPTION 'Is business par abhi bahut requests aa rahi hain. Kripya 10 minute baad dobara try karein.';
  END IF;

  -- Keep duplicate-pending protection for the same business and mobile number.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_business_id::text || ':' || clean_phone, 0)
  );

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
    SELECT r.validity_days FROM public.rewards r
    WHERE r.business_id = p_business_id AND r.active = true
    ORDER BY r.visits_required ASC LIMIT 1
  ),15) INTO challenge_days;

  INSERT INTO public.customer_reward_journeys AS existing_journey(
    business_id,customer_id,started_at,expires_at,visits_at_start,validity_days
  )
  VALUES(
    p_business_id,customer_row_id,now(),
    now() + make_interval(days => challenge_days),visit_count,challenge_days
  )
  ON CONFLICT(business_id,customer_id) DO UPDATE
  SET started_at = EXCLUDED.started_at,
      expires_at = EXCLUDED.expires_at,
      visits_at_start = EXCLUDED.visits_at_start,
      validity_days = EXCLUDED.validity_days
  WHERE existing_journey.expires_at <= now();

  INSERT INTO public.pending_visits(business_id,customer_name,customer_phone)
  VALUES(p_business_id,trim(p_customer_name),trim(p_customer_phone))
  RETURNING id INTO new_id;

  RETURN new_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.giftora_request_visit(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_request_visit(uuid,text,text) TO anon, authenticated;
