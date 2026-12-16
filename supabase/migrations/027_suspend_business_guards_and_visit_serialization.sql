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
