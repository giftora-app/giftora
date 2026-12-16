-- GIFTORA: per-customer challenge starts on first completed QR registration.
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS minimum_bill_amount numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE public.visits
  ADD COLUMN IF NOT EXISTS bill_amount numeric(10,2);
ALTER TABLE public.pending_visits
  ADD COLUMN IF NOT EXISTS bill_amount numeric(10,2);

CREATE TABLE IF NOT EXISTS public.customer_reward_journeys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  visits_at_start integer NOT NULL DEFAULT 0,
  validity_days integer NOT NULL DEFAULT 15 CHECK (validity_days BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(business_id, customer_id)
);
ALTER TABLE public.customer_reward_journeys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_reward_journeys FROM PUBLIC, anon, authenticated;

-- First QR registration creates the customer and starts their own challenge timer.
CREATE OR REPLACE FUNCTION public.giftora_request_visit(
  p_business_id uuid, p_customer_name text, p_customer_phone text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  new_id uuid;
  customer_row_id uuid;
  clean_phone text;
  challenge_days integer;
  visit_count integer;
BEGIN
  clean_phone := regexp_replace(COALESCE(p_customer_phone,''),'[^0-9]','','g');
  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id=p_business_id AND COALESCE(account_status,'active')='active') THEN
    RAISE EXCEPTION 'Business not found or inactive';
  END IF;
  IF char_length(trim(COALESCE(p_customer_name,''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Please enter a valid name';
  END IF;
  IF char_length(clean_phone) NOT BETWEEN 10 AND 15 THEN
    RAISE EXCEPTION 'Please enter a valid phone number';
  END IF;

  SELECT c.id INTO customer_row_id
  FROM public.customers c
  WHERE c.business_id=p_business_id
    AND regexp_replace(COALESCE(c.phone,''),'[^0-9]','','g')=clean_phone
  ORDER BY c.created_at ASC LIMIT 1;

  IF customer_row_id IS NULL THEN
    INSERT INTO public.customers(business_id,name,phone)
    VALUES(p_business_id,trim(p_customer_name),trim(p_customer_phone))
    RETURNING id INTO customer_row_id;
  END IF;

  SELECT count(*)::integer INTO visit_count FROM public.visits
  WHERE business_id=p_business_id AND customer_id=customer_row_id;

  SELECT COALESCE((
    SELECT r.validity_days FROM public.rewards r
    WHERE r.business_id=p_business_id AND r.active=true
    ORDER BY r.visits_required ASC LIMIT 1
  ),15) INTO challenge_days;

  INSERT INTO public.customer_reward_journeys(
    business_id,customer_id,started_at,expires_at,visits_at_start,validity_days
  ) VALUES(
    p_business_id,customer_row_id,now(),now()+make_interval(days=>challenge_days),visit_count,challenge_days
  ) ON CONFLICT(business_id,customer_id) DO NOTHING;

  INSERT INTO public.pending_visits(business_id,customer_name,customer_phone)
  VALUES(p_business_id,trim(p_customer_name),trim(p_customer_phone))
  RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.giftora_request_visit(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_request_visit(uuid,text,text) TO anon,authenticated;

-- Owner must record the real bill; the amount stays private in the business database.
DROP FUNCTION IF EXISTS public.giftora_process_pending_visit(uuid,boolean);
CREATE OR REPLACE FUNCTION public.giftora_process_pending_visit(
  p_pending_id uuid, p_approve boolean, p_bill_amount numeric DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  pending_row public.pending_visits%ROWTYPE;
  customer_row_id uuid;
  minimum_bill numeric(10,2);
BEGIN
  SELECT pv.* INTO pending_row
  FROM public.pending_visits pv
  JOIN public.businesses b ON b.id=pv.business_id
  WHERE pv.id=p_pending_id AND b.owner_id=auth.uid() AND pv.status='pending'
  FOR UPDATE OF pv;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pending visit not found or not authorized'; END IF;

  IF p_approve THEN
    IF p_bill_amount IS NULL OR p_bill_amount < 0 THEN
      RAISE EXCEPTION 'Enter the actual bill amount';
    END IF;
    SELECT COALESCE(b.minimum_bill_amount,0) INTO minimum_bill
    FROM public.businesses b WHERE b.id=pending_row.business_id;
    IF p_bill_amount < minimum_bill THEN
      RAISE EXCEPTION 'Minimum bill amount is ₹%', minimum_bill;
    END IF;

    SELECT c.id INTO customer_row_id FROM public.customers c
    WHERE c.business_id=pending_row.business_id
      AND regexp_replace(c.phone,'[^0-9]','','g')=regexp_replace(pending_row.customer_phone,'[^0-9]','','g')
    ORDER BY c.created_at ASC LIMIT 1;
    IF customer_row_id IS NULL THEN
      INSERT INTO public.customers(business_id,name,phone)
      VALUES(pending_row.business_id,pending_row.customer_name,pending_row.customer_phone)
      RETURNING id INTO customer_row_id;
    END IF;

    INSERT INTO public.customer_reward_journeys(business_id,customer_id,started_at,expires_at,visits_at_start,validity_days)
    SELECT pending_row.business_id,customer_row_id,now(),
      now()+make_interval(days=>COALESCE((SELECT r.validity_days FROM public.rewards r
        WHERE r.business_id=pending_row.business_id AND r.active=true ORDER BY r.visits_required LIMIT 1),15)),
      (SELECT count(*) FROM public.visits v WHERE v.business_id=pending_row.business_id AND v.customer_id=customer_row_id),
      COALESCE((SELECT r.validity_days FROM public.rewards r
        WHERE r.business_id=pending_row.business_id AND r.active=true ORDER BY r.visits_required LIMIT 1),15)
    ON CONFLICT(business_id,customer_id) DO NOTHING;

    INSERT INTO public.visits(business_id,customer_id,visit_date,bill_amount)
    VALUES(pending_row.business_id,customer_row_id,CURRENT_DATE,p_bill_amount);
    UPDATE public.pending_visits SET status='approved',processed_at=now(),bill_amount=p_bill_amount WHERE id=p_pending_id;
  ELSE
    UPDATE public.pending_visits SET status='rejected',processed_at=now() WHERE id=p_pending_id;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.giftora_process_pending_visit(uuid,boolean,numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_process_pending_visit(uuid,boolean,numeric) TO authenticated;

-- Reward boxes are counted only within the customer's original challenge window.
CREATE OR REPLACE FUNCTION public.giftora_record_reward_unlock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; total_visits integer; journey_row public.customer_reward_journeys%ROWTYPE;
BEGIN
  SELECT * INTO journey_row FROM public.customer_reward_journeys
  WHERE customer_id=NEW.customer_id AND business_id=NEW.business_id;
  IF NOT FOUND OR now() > journey_row.expires_at THEN RETURN NEW; END IF;

  SELECT count(*)::integer INTO total_visits FROM public.visits v
  WHERE v.customer_id=NEW.customer_id AND v.business_id=NEW.business_id;

  FOR r IN SELECT id,visits_required FROM public.rewards
    WHERE business_id=NEW.business_id AND active=true
  LOOP
    IF total_visits-journey_row.visits_at_start >= r.visits_required THEN
      INSERT INTO public.customer_reward_unlocks(
        business_id,customer_id,reward_id,visits_at_unlock,unlocked_at,expires_at
      ) VALUES (
        NEW.business_id,NEW.customer_id,r.id,total_visits,journey_row.started_at,journey_row.expires_at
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

-- A customer PIN is required to read their own journey start/expiry details.
CREATE OR REPLACE FUNCTION public.giftora_customer_journey_status(
  p_business_id uuid, p_phone text, p_pin text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE digits text; c public.customers%ROWTYPE; cred public.customer_pin_credentials%ROWTYPE; result jsonb;
BEGIN
  digits:=regexp_replace(COALESCE(p_phone,''),'[^0-9]','','g');
  IF char_length(digits) NOT BETWEEN 10 AND 15 OR p_pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Mobile number ya 4-digit PIN check karein';
  END IF;
  SELECT * INTO c FROM public.customers
  WHERE business_id=p_business_id AND regexp_replace(COALESCE(phone,''),'[^0-9]','','g')=digits
  ORDER BY created_at ASC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer nahi mila'; END IF;
  SELECT * INTO cred FROM public.customer_pin_credentials WHERE customer_id=c.id;
  IF NOT FOUND OR cred.locked_until>now() OR extensions.crypt(p_pin,cred.pin_hash)<>cred.pin_hash THEN
    RAISE EXCEPTION 'Mobile number ya PIN sahi nahi hai';
  END IF;
  SELECT jsonb_build_object(
    'started_at',j.started_at,
    'expires_at',j.expires_at,
    'visits_at_start',j.visits_at_start,
    'validity_days',j.validity_days
  ) INTO result
  FROM public.customer_reward_journeys j
  WHERE j.business_id=p_business_id AND j.customer_id=c.id;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.giftora_customer_journey_status(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_customer_journey_status(uuid,text,text) TO anon,authenticated;
