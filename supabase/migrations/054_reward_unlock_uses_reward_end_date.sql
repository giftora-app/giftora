-- GIFTORA 054: use the configured reward end date for customer reward unlock expiry.
-- This keeps the customer reward countdown and redemption validity aligned
-- with the dates configured by the business owner.
BEGIN;

CREATE OR REPLACE FUNCTION public.giftora_record_reward_unlock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  total_visits integer;
  baseline integer;
  reward_expires_at timestamptz;
BEGIN
  SELECT count(*)::integer INTO total_visits
  FROM public.visits v
  WHERE v.customer_id = NEW.customer_id
    AND v.business_id = NEW.business_id;

  FOR r IN
    SELECT id, visits_required, validity_days, end_date
    FROM public.rewards
    WHERE business_id = NEW.business_id
      AND active = true
  LOOP
    SELECT COALESCE((
      SELECT rr.visits_at_redemption
      FROM public.reward_redemptions rr
      WHERE rr.customer_id = NEW.customer_id
        AND rr.reward_id = r.id
        AND rr.business_id = NEW.business_id
      ORDER BY rr.redeemed_at DESC
      LIMIT 1
    ), 0) INTO baseline;

    IF total_visits - baseline >= r.visits_required THEN
      reward_expires_at := CASE
        WHEN r.end_date IS NOT NULL
          THEN (r.end_date + 1)::timestamp - interval '1 second'
        ELSE now() + make_interval(days => r.validity_days)
      END;

      INSERT INTO public.customer_reward_unlocks(
        business_id, customer_id, reward_id, visits_at_unlock, unlocked_at, expires_at
      )
      VALUES (
        NEW.business_id, NEW.customer_id, r.id, total_visits, now(), reward_expires_at
      )
      ON CONFLICT(customer_id, reward_id, visits_at_unlock) DO NOTHING;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

-- Bring existing, currently redeemable unlocks in line with the owner's end date.
UPDATE public.customer_reward_unlocks u
SET expires_at = (r.end_date + 1)::timestamp - interval '1 second'
FROM public.rewards r
WHERE r.id = u.reward_id
  AND r.business_id = u.business_id
  AND r.active = true
  AND r.end_date IS NOT NULL
  AND u.redeemed_at IS NULL
  AND u.expires_at > now();

COMMIT;

-- Keep the customer's challenge countdown on the same configured reward end date.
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
  challenge_expires_at timestamptz;
  visit_count integer;
  active_reward_end date;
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

  SELECT count(*)::integer INTO visit_count
  FROM public.visits
  WHERE business_id = p_business_id AND customer_id = customer_row_id;

  SELECT r.validity_days, r.end_date
  INTO challenge_days, active_reward_end
  FROM public.rewards r
  WHERE r.business_id = p_business_id AND r.active = true
  ORDER BY r.visits_required ASC
  LIMIT 1;

  challenge_days := COALESCE(challenge_days, 15);

  IF active_reward_end IS NOT NULL THEN
    challenge_expires_at := (active_reward_end + 1)::timestamp - interval '1 second';
  ELSE
    challenge_expires_at := now() + make_interval(days => challenge_days);
  END IF;

  INSERT INTO public.customer_reward_journeys AS existing_journey(
    business_id, customer_id, started_at, expires_at, visits_at_start, validity_days
  )
  VALUES (
    p_business_id, customer_row_id, now(),
    challenge_expires_at, visit_count, challenge_days
  )
  ON CONFLICT (business_id, customer_id) DO UPDATE
  SET started_at = EXCLUDED.started_at,
      expires_at = EXCLUDED.expires_at,
      visits_at_start = EXCLUDED.visits_at_start,
      validity_days = EXCLUDED.validity_days
  WHERE existing_journey.expires_at <= now();

  INSERT INTO public.pending_visits(business_id, customer_name, customer_phone)
  VALUES (p_business_id, trim(p_customer_name), trim(p_customer_phone))
  RETURNING id INTO new_id;

  RETURN new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_request_visit(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_request_visit(uuid,text,text) TO anon, authenticated;

-- Fix already-open challenge countdowns using the current active reward end date.
UPDATE public.customer_reward_journeys j
SET expires_at = (r.end_date + 1)::timestamp - interval '1 second'
FROM public.rewards r
WHERE r.business_id = j.business_id
  AND r.active = true
  AND r.end_date IS NOT NULL
  AND j.expires_at > now();
