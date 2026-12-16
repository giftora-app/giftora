-- GIFTORA: start each customer's reward validity when the reward unlocks.
-- Keep the database limit aligned with the 1-100 day dashboard field.
ALTER TABLE public.rewards
  DROP CONSTRAINT IF EXISTS rewards_validity_days_check,
  ADD CONSTRAINT rewards_validity_days_check CHECK (validity_days BETWEEN 1 AND 100);

CREATE TABLE IF NOT EXISTS public.customer_reward_unlocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  reward_id uuid NOT NULL REFERENCES public.rewards(id) ON DELETE CASCADE,
  visits_at_unlock integer NOT NULL,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  redeemed_at timestamptz,
  UNIQUE(customer_id, reward_id, visits_at_unlock)
);
CREATE INDEX IF NOT EXISTS customer_reward_unlocks_customer_idx
  ON public.customer_reward_unlocks(customer_id, business_id, reward_id, unlocked_at DESC);
ALTER TABLE public.customer_reward_unlocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_reward_unlocks FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.giftora_record_reward_unlock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; total_visits integer; baseline integer;
BEGIN
  SELECT count(*)::integer INTO total_visits
  FROM public.visits v WHERE v.customer_id=NEW.customer_id AND v.business_id=NEW.business_id;

  FOR r IN SELECT id, visits_required, validity_days FROM public.rewards
    WHERE business_id=NEW.business_id AND active=true
  LOOP
    SELECT COALESCE((
      SELECT rr.visits_at_redemption FROM public.reward_redemptions rr
      WHERE rr.customer_id=NEW.customer_id AND rr.reward_id=r.id AND rr.business_id=NEW.business_id
      ORDER BY rr.redeemed_at DESC LIMIT 1
    ),0) INTO baseline;

    IF total_visits-baseline >= r.visits_required THEN
      INSERT INTO public.customer_reward_unlocks(
        business_id,customer_id,reward_id,visits_at_unlock,unlocked_at,expires_at
      ) VALUES (
        NEW.business_id,NEW.customer_id,r.id,total_visits,now(),
        now() + make_interval(days => r.validity_days)
      ) ON CONFLICT(customer_id,reward_id,visits_at_unlock) DO NOTHING;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS giftora_reward_unlock_after_visit ON public.visits;
CREATE TRIGGER giftora_reward_unlock_after_visit
AFTER INSERT ON public.visits
FOR EACH ROW EXECUTE FUNCTION public.giftora_record_reward_unlock();

-- Backfill customers who already completed the visit requirement before this feature was enabled.
INSERT INTO public.customer_reward_unlocks(
  business_id,customer_id,reward_id,visits_at_unlock,unlocked_at,expires_at
)
SELECT c.business_id,c.id,r.id,counts.total_visits,now(),
       now()+make_interval(days => r.validity_days)
FROM public.customers c
JOIN public.rewards r ON r.business_id=c.business_id AND r.active=true
CROSS JOIN LATERAL (
  SELECT count(*)::integer AS total_visits FROM public.visits v
  WHERE v.customer_id=c.id AND v.business_id=c.business_id
) counts
WHERE counts.total_visits - COALESCE((
  SELECT rr.visits_at_redemption FROM public.reward_redemptions rr
  WHERE rr.customer_id=c.id AND rr.reward_id=r.id AND rr.business_id=c.business_id
  ORDER BY rr.redeemed_at DESC LIMIT 1
),0) >= r.visits_required
ON CONFLICT(customer_id,reward_id,visits_at_unlock) DO NOTHING;

-- A redemption is allowed only while that customer's unlocked reward is still valid.
CREATE OR REPLACE FUNCTION public.giftora_redeem_customer_reward(
  p_customer_id uuid, p_reward_id uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  customer_business uuid; reward_business uuid; current_visits integer;
  previous_baseline integer := 0; redemption_id uuid; unlock_row public.customer_reward_unlocks%ROWTYPE;
BEGIN
  SELECT c.business_id INTO customer_business
  FROM public.customers c JOIN public.businesses b ON b.id=c.business_id
  WHERE c.id=p_customer_id AND b.owner_id=auth.uid() FOR UPDATE OF c;
  IF customer_business IS NULL THEN RAISE EXCEPTION 'Customer not found or not authorized'; END IF;

  SELECT r.business_id INTO reward_business FROM public.rewards r
  WHERE r.id=p_reward_id AND r.active=true;
  IF reward_business IS NULL OR reward_business<>customer_business THEN
    RAISE EXCEPTION 'Reward not found or inactive for this business';
  END IF;

  SELECT * INTO unlock_row FROM public.customer_reward_unlocks
  WHERE customer_id=p_customer_id AND reward_id=p_reward_id
    AND business_id=customer_business AND redeemed_at IS NULL
  ORDER BY unlocked_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer reward is not unlocked'; END IF;
  IF unlock_row.expires_at <= now() THEN RAISE EXCEPTION 'Customer reward has expired'; END IF;

  SELECT count(*)::integer INTO current_visits FROM public.visits
  WHERE customer_id=p_customer_id AND business_id=customer_business;
  INSERT INTO public.reward_redemptions(business_id,customer_id,reward_id,redeemed_at,visits_at_redemption)
  VALUES(customer_business,p_customer_id,p_reward_id,now(),current_visits)
  RETURNING id INTO redemption_id;
  UPDATE public.customer_reward_unlocks SET redeemed_at=now() WHERE id=unlock_row.id;
  RETURN redemption_id;
END;
$$;
REVOKE ALL ON FUNCTION public.giftora_redeem_customer_reward(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_redeem_customer_reward(uuid,uuid) TO authenticated;

-- Return unlock and expiry details only as part of the successful customer PIN login response.
-- GIFTORA: safe staff-issued customer PIN login.
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.customer_pin_credentials (
  customer_id uuid PRIMARY KEY REFERENCES public.customers(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  pin_hash text NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.customer_pin_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_pin_credentials FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.customer_pin_login_attempts (
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  phone_digits text NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, phone_digits)
);
ALTER TABLE public.customer_pin_login_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_pin_login_attempts FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.giftora_owner_set_customer_pin(p_customer_id uuid, p_pin text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE c public.customers%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR p_pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Enter a valid 4-digit PIN';
  END IF;
  SELECT * INTO c FROM public.customers WHERE id=p_customer_id;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.businesses b WHERE b.id=c.business_id AND b.owner_id=auth.uid()
  ) THEN RAISE EXCEPTION 'Customer not found or not authorized'; END IF;
  INSERT INTO public.customer_pin_credentials(customer_id,business_id,pin_hash,failed_attempts,locked_until,updated_at)
  VALUES(c.id,c.business_id,extensions.crypt(p_pin,extensions.gen_salt('bf')),0,NULL,now())
  ON CONFLICT(customer_id) DO UPDATE SET
    business_id=EXCLUDED.business_id,pin_hash=EXCLUDED.pin_hash,
    failed_attempts=0,locked_until=NULL,updated_at=now();
END; $$;
REVOKE ALL ON FUNCTION public.giftora_owner_set_customer_pin(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.giftora_owner_set_customer_pin(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.giftora_customer_pin_login(p_business_id uuid,p_phone text,p_pin text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,auth,extensions AS $$
DECLARE
  digits text;
  c public.customers%ROWTYPE;
  cred public.customer_pin_credentials%ROWTYPE;
  attempts public.customer_pin_login_attempts%ROWTYPE;
  result jsonb;
BEGIN
  digits := regexp_replace(coalesce(p_phone,''),'[^0-9]','','g');
  IF char_length(digits) NOT BETWEEN 10 AND 15 OR p_pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Mobile number ya 4-digit PIN check karein';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id=p_business_id AND coalesce(account_status,'active')='active') THEN
    RAISE EXCEPTION 'Business nahi mila';
  END IF;
  INSERT INTO public.customer_pin_login_attempts(business_id,phone_digits)
  VALUES(p_business_id,digits) ON CONFLICT DO NOTHING;
  SELECT * INTO attempts FROM public.customer_pin_login_attempts
  WHERE business_id=p_business_id AND phone_digits=digits FOR UPDATE;
  IF attempts.locked_until IS NOT NULL AND attempts.locked_until>now() THEN
    RAISE EXCEPTION 'Bahut attempts ho gaye. 15 minute baad try karein.';
  END IF;
  SELECT * INTO c FROM public.customers
  WHERE business_id=p_business_id
    AND regexp_replace(coalesce(phone,''),'[^0-9]','','g')=digits
  ORDER BY created_at ASC LIMIT 1;
  IF NOT FOUND THEN
    UPDATE public.customer_pin_login_attempts SET failed_attempts=failed_attempts+1,
      locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE NULL END,
      updated_at=now() WHERE business_id=p_business_id AND phone_digits=digits;
    RAISE EXCEPTION 'Mobile number ya PIN sahi nahi hai';
  END IF;
  SELECT * INTO cred FROM public.customer_pin_credentials WHERE customer_id=c.id;
  IF NOT FOUND OR (cred.locked_until IS NOT NULL AND cred.locked_until>now())
     OR extensions.crypt(p_pin,cred.pin_hash) <> cred.pin_hash THEN
    UPDATE public.customer_pin_login_attempts SET failed_attempts=failed_attempts+1,
      locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE NULL END,
      updated_at=now() WHERE business_id=p_business_id AND phone_digits=digits;
    UPDATE public.customer_pin_credentials SET failed_attempts=failed_attempts+1,
      locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE NULL END,
      updated_at=now() WHERE customer_id=c.id;
    RAISE EXCEPTION 'Mobile number ya PIN sahi nahi hai';
  END IF;
  UPDATE public.customer_pin_credentials SET failed_attempts=0,locked_until=NULL,updated_at=now() WHERE customer_id=c.id;
  UPDATE public.customer_pin_login_attempts SET failed_attempts=0,locked_until=NULL,updated_at=now()
    WHERE business_id=p_business_id AND phone_digits=digits;

  SELECT jsonb_build_object(
    'phone',c.phone,
    'business',jsonb_build_object(
      'business_id',c.business_id,'business_name',b.business_name,'logo_url',b.logo_url,
      'total_visits',(SELECT count(*) FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id),
      'last_visit',(SELECT max(v.visit_date) FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id),
      'visit_history',coalesce((SELECT jsonb_agg(h.visit_date ORDER BY h.visit_date DESC) FROM
        (SELECT v.visit_date FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id
         ORDER BY v.visit_date DESC LIMIT 20) h),'[]'::jsonb),
      'rewards',coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id',r.id,'reward_name',r.reward_name,'description',r.description,'visits_required',r.visits_required,
        'progress',least(greatest((SELECT count(*) FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id)
          -coalesce((SELECT rr.visits_at_redemption FROM public.reward_redemptions rr
            WHERE rr.customer_id=c.id AND rr.reward_id=r.id AND rr.business_id=c.business_id
            ORDER BY rr.redeemed_at DESC LIMIT 1),0),0),r.visits_required),
        'eligible',(SELECT count(*) FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id)
          -coalesce((SELECT rr.visits_at_redemption FROM public.reward_redemptions rr
            WHERE rr.customer_id=c.id AND rr.reward_id=r.id AND rr.business_id=c.business_id
            ORDER BY rr.redeemed_at DESC LIMIT 1),0)>=r.visits_required,
        'redeemed_count',(SELECT count(*) FROM public.reward_redemptions rr
          WHERE rr.customer_id=c.id AND rr.reward_id=r.id AND rr.business_id=c.business_id),
        'unlocked_at',(SELECT u.unlocked_at FROM public.customer_reward_unlocks u
          WHERE u.customer_id=c.id AND u.reward_id=r.id AND u.business_id=c.business_id
            AND u.redeemed_at IS NULL ORDER BY u.unlocked_at DESC LIMIT 1),
        'expires_at',(SELECT u.expires_at FROM public.customer_reward_unlocks u
          WHERE u.customer_id=c.id AND u.reward_id=r.id AND u.business_id=c.business_id
            AND u.redeemed_at IS NULL ORDER BY u.unlocked_at DESC LIMIT 1),
        'expired',(SELECT u.expires_at <= now() FROM public.customer_reward_unlocks u
          WHERE u.customer_id=c.id AND u.reward_id=r.id AND u.business_id=c.business_id
            AND u.redeemed_at IS NULL ORDER BY u.unlocked_at DESC LIMIT 1)
      )) FROM public.rewards r WHERE r.business_id=c.business_id AND r.active=true),'[]'::jsonb)
    )
  ) INTO result
  FROM public.businesses b WHERE b.id=c.business_id;
  RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.giftora_customer_pin_login(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_customer_pin_login(uuid,text,text) TO anon,authenticated;

