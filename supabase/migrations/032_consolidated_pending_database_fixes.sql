-- GIFTORA CONSOLIDATED PENDING DATABASE FIXES
-- Review and run this ONE file in Supabase SQL Editor when ready.
-- Includes corrected 021/022 plus pending 023-028, 030 and 031.
-- Migration 002 (subscriptions/payments) is intentionally excluded.
-- Run as one transaction: any SQL error rolls back the entire batch.
BEGIN;


-- ============================================================
-- SOURCE: supabase/migrations/021_reject_null_customer_pin.sql
-- ============================================================

-- GIFTORA follow-up hardening: reject NULL PIN values explicitly.
-- Keeps persistent failed-attempt counters and 15-minute lockout behavior.
CREATE OR REPLACE FUNCTION public.giftora_customer_pin_login(
  p_business_id uuid,
  p_phone text,
  p_pin text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  digits text;
  c public.customers%ROWTYPE;
  cred public.customer_pin_credentials%ROWTYPE;
  attempts public.customer_pin_login_attempts%ROWTYPE;
  result jsonb;
BEGIN
  digits := regexp_replace(COALESCE(p_phone,''),'[^0-9]','','g');
  IF char_length(digits) NOT BETWEEN 10 AND 15
     OR COALESCE(p_pin,'') !~ '^[0-9]{4}$' THEN
    RETURN jsonb_build_object('error','Mobile number ya 4-digit PIN check karein');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.businesses
    WHERE id=p_business_id AND COALESCE(account_status,'active')='active'
  ) THEN
    RAISE EXCEPTION 'Business nahi mila';
  END IF;

  INSERT INTO public.customer_pin_login_attempts(business_id,phone_digits)
  VALUES(p_business_id,digits)
  ON CONFLICT (business_id,phone_digits) DO NOTHING;

  SELECT * INTO attempts
  FROM public.customer_pin_login_attempts
  WHERE business_id=p_business_id AND phone_digits=digits
  FOR UPDATE;

  IF attempts.locked_until IS NOT NULL AND attempts.locked_until>now() THEN
    RETURN jsonb_build_object('error','Bahut attempts ho gaye. 15 minute baad try karein.');
  END IF;

  SELECT * INTO c
  FROM public.customers
  WHERE business_id=p_business_id
    AND regexp_replace(COALESCE(phone,''),'[^0-9]','','g')=digits
  ORDER BY created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    UPDATE public.customer_pin_login_attempts
    SET failed_attempts=failed_attempts+1,
        locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE NULL END,
        updated_at=now()
    WHERE business_id=p_business_id AND phone_digits=digits;
    RETURN jsonb_build_object('error','Mobile number ya PIN sahi nahi hai');
  END IF;

  SELECT * INTO cred
  FROM public.customer_pin_credentials
  WHERE customer_id=c.id;

  IF NOT FOUND
     OR (cred.locked_until IS NOT NULL AND cred.locked_until>now())
     OR extensions.crypt(p_pin,cred.pin_hash)<>cred.pin_hash THEN
    UPDATE public.customer_pin_login_attempts
    SET failed_attempts=failed_attempts+1,
        locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE NULL END,
        updated_at=now()
    WHERE business_id=p_business_id AND phone_digits=digits;

    IF FOUND AND cred.customer_id IS NOT NULL THEN
      UPDATE public.customer_pin_credentials
      SET failed_attempts=failed_attempts+1,
          locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE NULL END,
          updated_at=now()
      WHERE customer_id=c.id;
    END IF;

    RETURN jsonb_build_object('error','Mobile number ya PIN sahi nahi hai');
  END IF;

  UPDATE public.customer_pin_credentials
  SET failed_attempts=0,locked_until=NULL,updated_at=now()
  WHERE customer_id=c.id;

  UPDATE public.customer_pin_login_attempts
  SET failed_attempts=0,locked_until=NULL,updated_at=now()
  WHERE business_id=p_business_id AND phone_digits=digits;

  SELECT jsonb_build_object(
    'phone',c.phone,
    'business',jsonb_build_object(
      'business_id',c.business_id,
      'business_name',b.business_name,
      'logo_url',b.logo_url,
      'total_visits',(SELECT count(*) FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id),
      'last_visit',(SELECT max(v.visit_date) FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id),
      'visit_history',COALESCE((
        SELECT jsonb_agg(h.visit_date ORDER BY h.visit_date DESC)
        FROM (
          SELECT v.visit_date FROM public.visits v
          WHERE v.customer_id=c.id AND v.business_id=c.business_id
          ORDER BY v.visit_date DESC LIMIT 20
        ) h
      ),'[]'::jsonb),
      'rewards',COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id',r.id,
          'reward_name',r.reward_name,
          'description',r.description,
          'visits_required',r.visits_required,
          'progress',LEAST(GREATEST(
            (SELECT count(*) FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id)
            - COALESCE((SELECT rr.visits_at_redemption FROM public.reward_redemptions rr
              WHERE rr.customer_id=c.id AND rr.reward_id=r.id AND rr.business_id=c.business_id
              ORDER BY rr.redeemed_at DESC LIMIT 1),0),0),r.visits_required),
          'eligible',(SELECT count(*) FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id)
            - COALESCE((SELECT rr.visits_at_redemption FROM public.reward_redemptions rr
              WHERE rr.customer_id=c.id AND rr.reward_id=r.id AND rr.business_id=c.business_id
              ORDER BY rr.redeemed_at DESC LIMIT 1),0)>=r.visits_required,
          'redeemed_count',(SELECT count(*) FROM public.reward_redemptions rr
            WHERE rr.customer_id=c.id AND rr.reward_id=r.id AND rr.business_id=c.business_id),
          'unlocked_at',(SELECT u.unlocked_at FROM public.customer_reward_unlocks u
            WHERE u.customer_id=c.id AND u.reward_id=r.id AND u.business_id=c.business_id
              AND u.redeemed_at IS NULL AND u.expires_at>now()
            ORDER BY u.unlocked_at DESC LIMIT 1),
          'expires_at',(SELECT u.expires_at FROM public.customer_reward_unlocks u
            WHERE u.customer_id=c.id AND u.reward_id=r.id AND u.business_id=c.business_id
              AND u.redeemed_at IS NULL AND u.expires_at>now()
            ORDER BY u.unlocked_at DESC LIMIT 1),
          'expired',COALESCE((SELECT (u.redeemed_at IS NULL AND u.expires_at<=now())
            FROM public.customer_reward_unlocks u
            WHERE u.customer_id=c.id AND u.reward_id=r.id AND u.business_id=c.business_id
            ORDER BY u.unlocked_at DESC LIMIT 1),false)
        ))
        FROM public.rewards r
        WHERE r.business_id=c.business_id AND r.active=true
      ),'[]'::jsonb)
    )
  ) INTO result
  FROM public.businesses b
  WHERE b.id=c.business_id;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_customer_pin_login(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_customer_pin_login(uuid,text,text) TO anon,authenticated;


-- ============================================================
-- SOURCE: supabase/migrations/022_persist_journey_pin_lockout.sql
-- ============================================================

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

  IF char_length(digits) NOT BETWEEN 10 AND 15
     OR COALESCE(p_pin,'') !~ '^[0-9]{4}$' THEN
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


-- ============================================================
-- SOURCE: supabase/migrations/023_align_reward_settings_limits.sql
-- ============================================================

-- GIFTORA: keep basic business account status separate from subscriptions/payments.
-- This supports Master Admin suspend/reactivate controls without enabling paid plans.
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS subscription_plan text,
  ADD COLUMN IF NOT EXISTS subscription_start date,
  ADD COLUMN IF NOT EXISTS subscription_end date;

ALTER TABLE public.businesses
  DROP CONSTRAINT IF EXISTS businesses_account_status_check;
ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_account_status_check
  CHECK (account_status IN ('active', 'suspended', 'expired'));

-- Align database reward limits with the shared owner dashboard.
-- Dashboard allows 1-100 validity days and uses singular "Drink" category.
ALTER TABLE public.rewards
  DROP CONSTRAINT IF EXISTS rewards_validity_days_check,
  ADD CONSTRAINT rewards_validity_days_check
    CHECK (validity_days BETWEEN 1 AND 100);

ALTER TABLE public.rewards
  DROP CONSTRAINT IF EXISTS rewards_category_check,
  ADD CONSTRAINT rewards_category_check
    CHECK (category IN ('Food', 'Drink', 'Drinks', 'Discount', 'Special Gift', 'Other'));


-- ============================================================
-- SOURCE: supabase/migrations/024_owner_reward_queue_uses_unlocks.sql
-- ============================================================

-- GIFTORA: show one redeem button only for each reward actually unlocked.
-- Keep the owner queue aligned with the redemption function and ignore expired unlocks.
CREATE OR REPLACE FUNCTION public.giftora_owner_reward_ready_customers(p_business_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = p_business_id AND b.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Business not found or not authorized';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'customer_id', c.id,
        'customer_name', c.name,
        'customer_phone', c.phone,
        'reward_id', r.id,
        'reward_name', r.reward_name,
        'visits_required', r.visits_required,
        'new_visits', r.visits_required
      )
      ORDER BY c.name, r.reward_name
    ),
    '[]'::jsonb
  )
  INTO result
  FROM (
    SELECT DISTINCT ON (u.business_id, u.customer_id, u.reward_id)
      u.business_id, u.customer_id, u.reward_id, u.unlocked_at, u.expires_at
    FROM public.customer_reward_unlocks u
    WHERE u.business_id = p_business_id
      AND u.redeemed_at IS NULL
      AND u.expires_at > now()
    ORDER BY u.business_id, u.customer_id, u.reward_id, u.unlocked_at DESC
  ) u
  JOIN public.customers c
    ON c.id = u.customer_id AND c.business_id = u.business_id
  JOIN public.rewards r
    ON r.id = u.reward_id AND r.business_id = u.business_id
  WHERE r.active = true;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_owner_reward_ready_customers(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_owner_reward_ready_customers(uuid) TO authenticated;


-- ============================================================
-- SOURCE: supabase/migrations/025_prevent_duplicate_reward_unlocks.sql
-- ============================================================

-- GIFTORA: prevent repeated unlock rows for the same reward in one challenge cycle.
-- Reward expiry remains controlled by that reward's own validity_days setting.
CREATE OR REPLACE FUNCTION public.giftora_record_reward_unlock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  reward_row record;
  total_visits integer;
  journey_row public.customer_reward_journeys%ROWTYPE;
BEGIN
  -- Serialize concurrent approved visits for the same customer/business.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(NEW.business_id::text || ':' || NEW.customer_id::text, 0)
  );

  SELECT *
  INTO journey_row
  FROM public.customer_reward_journeys
  WHERE customer_id = NEW.customer_id
    AND business_id = NEW.business_id
  FOR UPDATE;

  IF NOT FOUND OR now() >= journey_row.expires_at THEN
    RETURN NEW;
  END IF;

  SELECT count(*)::integer
  INTO total_visits
  FROM public.visits v
  WHERE v.customer_id = NEW.customer_id
    AND v.business_id = NEW.business_id;

  FOR reward_row IN
    SELECT r.id, r.visits_required, r.validity_days
    FROM public.rewards r
    WHERE r.business_id = NEW.business_id
      AND r.active = true
  LOOP
    IF total_visits - journey_row.visits_at_start >= reward_row.visits_required
       AND NOT EXISTS (
         SELECT 1
         FROM public.customer_reward_unlocks u
         WHERE u.business_id = NEW.business_id
           AND u.customer_id = NEW.customer_id
           AND u.reward_id = reward_row.id
           AND u.redeemed_at IS NULL
           AND u.expires_at > now()
       )
    THEN
      INSERT INTO public.customer_reward_unlocks (
        business_id,
        customer_id,
        reward_id,
        visits_at_unlock,
        unlocked_at,
        expires_at
      )
      VALUES (
        NEW.business_id,
        NEW.customer_id,
        reward_row.id,
        total_visits,
        now(),
        now() + make_interval(days => reward_row.validity_days)
      )
      ON CONFLICT (customer_id, reward_id, visits_at_unlock) DO NOTHING;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_record_reward_unlock() FROM PUBLIC, anon, authenticated;


-- ============================================================
-- SOURCE: supabase/migrations/026_public_business_profile_details.sql
-- ============================================================

-- GIFTORA: expose the public business details needed on its own QR landing page.
CREATE OR REPLACE FUNCTION public.giftora_public_business(p_business_id uuid)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', b.id,
    'business_name', b.business_name,
    'logo_url', b.logo_url,
    'address', b.address,
    'phone', b.phone,
    'opening_hours', b.opening_hours,
    'instagram_url', b.instagram_url,
    'google_reviews_url', b.google_reviews_url
  )
  FROM public.businesses b
  WHERE b.id = p_business_id
    AND COALESCE(b.account_status, 'active') = 'active';
$$;

REVOKE ALL ON FUNCTION public.giftora_public_business(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_public_business(uuid) TO anon, authenticated;


-- ============================================================
-- SOURCE: supabase/migrations/027_suspend_business_guards_and_visit_serialization.sql
-- ============================================================

-- GIFTORA: enforce suspended-business restrictions and serialize approved check-ins.
-- The customer/business lock is acquired before inserting the visit, so concurrent
-- approvals are counted in order before the reward-unlock trigger runs.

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
BEGIN
  SELECT pv.* INTO pending_row
  FROM public.pending_visits pv
  JOIN public.businesses b ON b.id = pv.business_id
  WHERE pv.id = p_pending_id
    AND b.owner_id = auth.uid()
    AND COALESCE(b.account_status, 'active') = 'active'
    AND pv.status = 'pending'
  FOR UPDATE OF pv;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending visit not found, business inactive, or not authorized';
  END IF;

  IF p_approve THEN
    IF p_bill_amount IS NULL OR p_bill_amount < 0 THEN
      RAISE EXCEPTION 'Enter the actual bill amount';
    END IF;

    SELECT COALESCE(b.minimum_bill_amount, 0)
    INTO minimum_bill
    FROM public.businesses b
    WHERE b.id = pending_row.business_id;

    IF p_bill_amount < minimum_bill THEN
      RAISE EXCEPTION 'Minimum bill amount is ₹%', minimum_bill;
    END IF;

    SELECT c.id INTO customer_row_id
    FROM public.customers c
    WHERE c.business_id = pending_row.business_id
      AND regexp_replace(COALESCE(c.phone, ''), '[^0-9]', '', 'g') =
          regexp_replace(COALESCE(pending_row.customer_phone, ''), '[^0-9]', '', 'g')
    ORDER BY c.created_at ASC
    LIMIT 1
    FOR UPDATE;

    IF customer_row_id IS NULL THEN
      INSERT INTO public.customers(business_id, name, phone)
      VALUES (pending_row.business_id, pending_row.customer_name, pending_row.customer_phone)
      RETURNING id INTO customer_row_id;
    END IF;

    INSERT INTO public.customer_reward_journeys(
      business_id, customer_id, started_at, expires_at, visits_at_start, validity_days
    )
    SELECT pending_row.business_id, customer_row_id, now(),
      now() + make_interval(days => COALESCE((
        SELECT r.validity_days FROM public.rewards r
        WHERE r.business_id = pending_row.business_id AND r.active = true
        ORDER BY r.visits_required LIMIT 1
      ), 15)),
      (SELECT count(*) FROM public.visits v
       WHERE v.business_id = pending_row.business_id AND v.customer_id = customer_row_id),
      COALESCE((
        SELECT r.validity_days FROM public.rewards r
        WHERE r.business_id = pending_row.business_id AND r.active = true
        ORDER BY r.visits_required LIMIT 1
      ), 15)
    ON CONFLICT (business_id, customer_id) DO NOTHING;

    -- Lock before the new visit is inserted, not only inside the AFTER trigger.
    PERFORM pg_advisory_xact_lock(
      hashtextextended(pending_row.business_id::text || ':' || customer_row_id::text, 0)
    );

    INSERT INTO public.visits(business_id, customer_id, visit_date, bill_amount)
    VALUES (pending_row.business_id, customer_row_id, CURRENT_DATE, p_bill_amount);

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

CREATE OR REPLACE FUNCTION public.giftora_owner_set_customer_pin(
  p_customer_id uuid, p_pin text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  c public.customers%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR COALESCE(p_pin, '') !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Enter a valid 4-digit PIN';
  END IF;

  SELECT cust.* INTO c
  FROM public.customers cust
  JOIN public.businesses b ON b.id = cust.business_id
  WHERE cust.id = p_customer_id
    AND b.owner_id = auth.uid()
    AND COALESCE(b.account_status, 'active') = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found, business inactive, or not authorized';
  END IF;

  INSERT INTO public.customer_pin_credentials(
    customer_id, business_id, pin_hash, failed_attempts, locked_until, updated_at
  )
  VALUES (
    c.id, c.business_id, extensions.crypt(p_pin, extensions.gen_salt('bf')), 0, NULL, now()
  )
  ON CONFLICT (customer_id) DO UPDATE SET
    business_id = EXCLUDED.business_id,
    pin_hash = EXCLUDED.pin_hash,
    failed_attempts = 0,
    locked_until = NULL,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_owner_set_customer_pin(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.giftora_owner_set_customer_pin(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.giftora_redeem_customer_reward(
  p_customer_id uuid, p_reward_id uuid
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  customer_business uuid;
  reward_business uuid;
  reward_validity integer;
  current_visits integer;
  redemption_id uuid;
  unlock_row public.customer_reward_unlocks%ROWTYPE;
BEGIN
  SELECT c.business_id INTO customer_business
  FROM public.customers c
  JOIN public.businesses b ON b.id = c.business_id
  WHERE c.id = p_customer_id
    AND b.owner_id = auth.uid()
    AND COALESCE(b.account_status, 'active') = 'active'
  FOR UPDATE OF c;

  IF customer_business IS NULL THEN
    RAISE EXCEPTION 'Customer not found, business inactive, or not authorized';
  END IF;

  SELECT r.business_id, r.validity_days
  INTO reward_business, reward_validity
  FROM public.rewards r
  WHERE r.id = p_reward_id AND r.active = true;

  IF reward_business IS NULL OR reward_business <> customer_business THEN
    RAISE EXCEPTION 'Reward not found or inactive for this business';
  END IF;

  SELECT * INTO unlock_row
  FROM public.customer_reward_unlocks
  WHERE customer_id = p_customer_id
    AND reward_id = p_reward_id
    AND business_id = customer_business
    AND redeemed_at IS NULL
  ORDER BY unlocked_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer reward is not unlocked';
  END IF;

  IF unlock_row.expires_at <= now() THEN
    RAISE EXCEPTION 'Customer reward has expired';
  END IF;

  SELECT count(*)::integer INTO current_visits
  FROM public.visits
  WHERE customer_id = p_customer_id AND business_id = customer_business;

  INSERT INTO public.reward_redemptions(
    business_id, customer_id, reward_id, redeemed_at, visits_at_redemption
  )
  VALUES (customer_business, p_customer_id, p_reward_id, now(), current_visits)
  RETURNING id INTO redemption_id;

  UPDATE public.customer_reward_unlocks
  SET redeemed_at = now()
  WHERE id = unlock_row.id;

  UPDATE public.customer_reward_journeys
  SET started_at = now(),
      expires_at = now() + make_interval(days => reward_validity),
      visits_at_start = current_visits,
      validity_days = reward_validity
  WHERE business_id = customer_business AND customer_id = p_customer_id;

  RETURN redemption_id;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_redeem_customer_reward(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_redeem_customer_reward(uuid,uuid) TO authenticated;


-- ============================================================
-- SOURCE: supabase/migrations/028_restart_expired_customer_journey.sql
-- ============================================================

-- GIFTORA: allow a fresh reward journey after the previous challenge has expired.
-- Repeated scans during an active challenge do not reset its countdown.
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

  -- Prevent concurrent scans from creating duplicate pending requests.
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

  SELECT COALESCE((
    SELECT r.validity_days
    FROM public.rewards r
    WHERE r.business_id = p_business_id AND r.active = true
    ORDER BY r.visits_required ASC
    LIMIT 1
  ), 15) INTO challenge_days;

  INSERT INTO public.customer_reward_journeys AS existing_journey(
    business_id, customer_id, started_at, expires_at, visits_at_start, validity_days
  )
  VALUES (
    p_business_id, customer_row_id, now(),
    now() + make_interval(days => challenge_days),
    visit_count, challenge_days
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


-- ============================================================
-- SOURCE: supabase/migrations/030_dedupe_active_reward_unlocks.sql
-- ============================================================

-- GIFTORA: clean up multiple still-active unlocks created by the older trigger.
-- Keep the newest active unlock for each business/customer/reward combination.
WITH ranked_active_unlocks AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY business_id, customer_id, reward_id
      ORDER BY unlocked_at DESC, id DESC
    ) AS position
  FROM public.customer_reward_unlocks
  WHERE redeemed_at IS NULL
    AND expires_at > now()
)
UPDATE public.customer_reward_unlocks u
SET expires_at = now()
FROM ranked_active_unlocks ranked
WHERE u.id = ranked.id
  AND ranked.position > 1;


-- ============================================================
-- SOURCE: supabase/migrations/031_master_admin_business_deletion.sql
-- ============================================================

-- GIFTORA: allow only Master Admin to permanently remove a business and its records.
-- The owner login/auth account is deliberately retained.
CREATE OR REPLACE FUNCTION public.delete_giftora_business(p_business_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  owner_user_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_giftora_master_admin() THEN
    RAISE EXCEPTION 'Only GIFTORA Master Admin can delete a business';
  END IF;

  SELECT owner_id INTO owner_user_id
  FROM public.businesses
  WHERE id = p_business_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found';
  END IF;

  -- Remove this business's logo objects if Supabase Storage is available.
  IF to_regclass('storage.objects') IS NOT NULL THEN
    EXECUTE 'DELETE FROM storage.objects
             WHERE bucket_id = $1 AND name LIKE $2'
      USING 'business-logos', owner_user_id::text || '/' || p_business_id::text || '/%';
  END IF;

  -- Remove dependent customer-security and reward records first.
  DELETE FROM public.customer_pin_credentials WHERE business_id = p_business_id;
  DELETE FROM public.customer_pin_login_attempts WHERE business_id = p_business_id;
  DELETE FROM public.customer_reward_unlocks WHERE business_id = p_business_id;
  DELETE FROM public.customer_reward_journeys WHERE business_id = p_business_id;
  DELETE FROM public.reward_redemptions WHERE business_id = p_business_id;
  DELETE FROM public.visits WHERE business_id = p_business_id;
  DELETE FROM public.pending_visits WHERE business_id = p_business_id;
  DELETE FROM public.rewards WHERE business_id = p_business_id;
  DELETE FROM public.customers WHERE business_id = p_business_id;

  -- Payment ledger exists only if the optional subscription migration was installed.
  IF to_regclass('public.business_payments') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public.business_payments WHERE business_id = $1'
      USING p_business_id;
  END IF;

  DELETE FROM public.businesses WHERE id = p_business_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_giftora_business(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_giftora_business(uuid) TO authenticated;


COMMIT;
