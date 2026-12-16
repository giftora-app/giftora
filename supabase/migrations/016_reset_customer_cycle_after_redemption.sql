-- GIFTORA: reset each customer's visible visit cycle after every reward redemption.
CREATE OR REPLACE FUNCTION public.giftora_redeem_customer_reward(
  p_customer_id uuid, p_reward_id uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  customer_business uuid;
  reward_business uuid;
  current_visits integer;
  reward_validity integer;
  redemption_id uuid;
  unlock_row public.customer_reward_unlocks%ROWTYPE;
BEGIN
  SELECT c.business_id INTO customer_business
  FROM public.customers c
  JOIN public.businesses b ON b.id=c.business_id
  WHERE c.id=p_customer_id AND b.owner_id=auth.uid()
  FOR UPDATE OF c;
  IF customer_business IS NULL THEN
    RAISE EXCEPTION 'Customer not found or not authorized';
  END IF;

  SELECT r.business_id, r.validity_days
  INTO reward_business, reward_validity
  FROM public.rewards r
  WHERE r.id=p_reward_id AND r.active=true;
  IF reward_business IS NULL OR reward_business<>customer_business THEN
    RAISE EXCEPTION 'Reward not found or inactive for this business';
  END IF;

  SELECT * INTO unlock_row
  FROM public.customer_reward_unlocks
  WHERE customer_id=p_customer_id AND reward_id=p_reward_id
    AND business_id=customer_business AND redeemed_at IS NULL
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
  WHERE customer_id=p_customer_id AND business_id=customer_business;

  INSERT INTO public.reward_redemptions(
    business_id,customer_id,reward_id,redeemed_at,visits_at_redemption
  )
  VALUES(customer_business,p_customer_id,p_reward_id,now(),current_visits)
  RETURNING id INTO redemption_id;

  UPDATE public.customer_reward_unlocks
  SET redeemed_at=now()
  WHERE id=unlock_row.id;

  -- Start a fresh visible visit cycle and fresh challenge window.
  UPDATE public.customer_reward_journeys
  SET started_at=now(),
      expires_at=now()+make_interval(days=>reward_validity),
      visits_at_start=current_visits,
      validity_days=reward_validity
  WHERE business_id=customer_business AND customer_id=p_customer_id;

  RETURN redemption_id;
END;
$$;
REVOKE ALL ON FUNCTION public.giftora_redeem_customer_reward(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_redeem_customer_reward(uuid,uuid) TO authenticated;
