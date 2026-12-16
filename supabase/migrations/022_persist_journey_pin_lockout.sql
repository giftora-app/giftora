-- GIFTORA security fix: persist failed attempts for the customer journey PIN check too.
-- Invalid credentials return JSON errors instead of raising exceptions that roll back counters.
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
  IF char_length(digits) NOT BETWEEN 10 AND 15 OR COALESCE(p_pin,'') !~ '^[0-9]{4} THEN
    RETURN jsonb_build_object('error','Mobile number ya 4-digit PIN check karein');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.businesses
    WHERE id = p_business_id AND COALESCE(account_status,'active') = 'active'
  ) THEN
    RETURN jsonb_build_object('error','Business nahi mila');
  END IF;

  INSERT INTO public.customer_pin_login_attempts(business_id, phone_digits)
  VALUES (p_business_id, digits)
  ON CONFLICT (business_id, phone_digits) DO NOTHING;

  SELECT * INTO attempts
  FROM public.customer_pin_login_attempts
  WHERE business_id = p_business_id AND phone_digits = digits
  FOR UPDATE;

  IF attempts.locked_until IS NOT NULL AND attempts.locked_until > now() THEN
    RETURN jsonb_build_object('error','Bahut attempts ho gaye. 15 minute baad try karein.');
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

    RETURN jsonb_build_object('error','Mobile number ya PIN sahi nahi hai');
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
GRANT EXECUTE ON FUNCTION public.giftora_customer_journey_status(uuid,text,text) TO anon, authenticated; THEN
    RETURN jsonb_build_object('error','Mobile number ya 4-digit PIN check karein');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.businesses
    WHERE id = p_business_id AND COALESCE(account_status,'active') = 'active'
  ) THEN
    RETURN jsonb_build_object('error','Business nahi mila');
  END IF;

  INSERT INTO public.customer_pin_login_attempts(business_id, phone_digits)
  VALUES (p_business_id, digits)
  ON CONFLICT (business_id, phone_digits) DO NOTHING;

  SELECT * INTO attempts
  FROM public.customer_pin_login_attempts
  WHERE business_id = p_business_id AND phone_digits = digits
  FOR UPDATE;

  IF attempts.locked_until IS NOT NULL AND attempts.locked_until > now() THEN
    RETURN jsonb_build_object('error','Bahut attempts ho gaye. 15 minute baad try karein.');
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

    RETURN jsonb_build_object('error','Mobile number ya PIN sahi nahi hai');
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
