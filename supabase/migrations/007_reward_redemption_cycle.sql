-- GIFTORA: reward redemption cycle and owner-side eligible customer list.
-- Run after migrations 001, 004, 005 and 006.

ALTER TABLE public.reward_redemptions
  ADD COLUMN IF NOT EXISTS visits_at_redemption integer NOT NULL DEFAULT 0;

-- Preserve a sensible visit baseline for any older redemption rows.
UPDATE public.reward_redemptions rr
SET visits_at_redemption = (
  SELECT count(*)::integer
  FROM public.visits v
  WHERE v.customer_id = rr.customer_id
    AND v.business_id = rr.business_id
    AND v.visit_date <= rr.redeemed_at::date
)
WHERE rr.visits_at_redemption = 0
  AND rr.redeemed_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.giftora_redeem_customer_reward(
  p_customer_id uuid,
  p_reward_id uuid
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  customer_business uuid;
  reward_business uuid;
  required_visits integer;
  current_visits integer;
  previous_baseline integer := 0;
  redemption_id uuid;
BEGIN
  SELECT c.business_id INTO customer_business
  FROM public.customers c
  JOIN public.businesses b ON b.id = c.business_id
  WHERE c.id = p_customer_id AND b.owner_id = auth.uid()
  FOR UPDATE OF c;

  IF customer_business IS NULL THEN
    RAISE EXCEPTION 'Customer not found or not authorized';
  END IF;

  SELECT r.business_id, r.visits_required
  INTO reward_business, required_visits
  FROM public.rewards r
  WHERE r.id = p_reward_id
    AND r.active = true;

  IF reward_business IS NULL OR reward_business <> customer_business THEN
    RAISE EXCEPTION 'Reward not found or inactive for this business';
  END IF;

  SELECT count(*)::integer INTO current_visits
  FROM public.visits v
  WHERE v.customer_id = p_customer_id
    AND v.business_id = customer_business;

  SELECT rr.visits_at_redemption INTO previous_baseline
  FROM public.reward_redemptions rr
  WHERE rr.customer_id = p_customer_id
    AND rr.reward_id = p_reward_id
    AND rr.business_id = customer_business
  ORDER BY rr.redeemed_at DESC
  LIMIT 1;

  previous_baseline := COALESCE(previous_baseline, 0);

  IF current_visits - previous_baseline < required_visits THEN
    RAISE EXCEPTION 'Customer has not completed enough new visits for this reward';
  END IF;

  INSERT INTO public.reward_redemptions(
    business_id, customer_id, reward_id, redeemed_at, visits_at_redemption
  )
  VALUES (
    customer_business, p_customer_id, p_reward_id, now(), current_visits
  )
  RETURNING id INTO redemption_id;

  RETURN redemption_id;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_redeem_customer_reward(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_redeem_customer_reward(uuid,uuid) TO authenticated;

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

  SELECT COALESCE(jsonb_agg(row_data ORDER BY customer_name), '[]'::jsonb)
  INTO result
  FROM (
    SELECT jsonb_build_object(
      'customer_id', c.id,
      'customer_name', c.name,
      'customer_phone', c.phone,
      'reward_id', r.id,
      'reward_name', r.reward_name,
      'visits_required', r.visits_required,
      'new_visits', GREATEST(
        count(v.id)::integer - COALESCE((
          SELECT rr.visits_at_redemption
          FROM public.reward_redemptions rr
          WHERE rr.customer_id = c.id
            AND rr.reward_id = r.id
            AND rr.business_id = p_business_id
          ORDER BY rr.redeemed_at DESC
          LIMIT 1
        ), 0),
        0
      )
    ) AS row_data,
    c.name AS customer_name
    FROM public.customers c
    CROSS JOIN public.rewards r
    LEFT JOIN public.visits v
      ON v.customer_id = c.id AND v.business_id = p_business_id
    WHERE c.business_id = p_business_id
      AND r.business_id = p_business_id
      AND r.active = true
    GROUP BY c.id, c.name, c.phone, r.id, r.reward_name, r.visits_required
    HAVING count(v.id)::integer - COALESCE((
      SELECT rr.visits_at_redemption
      FROM public.reward_redemptions rr
      WHERE rr.customer_id = c.id
        AND rr.reward_id = r.id
        AND rr.business_id = p_business_id
      ORDER BY rr.redeemed_at DESC
      LIMIT 1
    ), 0) >= r.visits_required
  ) ready;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_owner_reward_ready_customers(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_owner_reward_ready_customers(uuid) TO authenticated;
