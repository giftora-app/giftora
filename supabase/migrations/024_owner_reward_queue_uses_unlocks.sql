-- GIFTORA: show redeem buttons only for rewards actually unlocked by the challenge trigger.
-- This keeps the owner queue consistent with giftora_redeem_customer_reward().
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
        'new_visits', u.visits_at_unlock
      )
      ORDER BY c.name, r.reward_name
    ),
    '[]'::jsonb
  )
  INTO result
  FROM public.customer_reward_unlocks u
  JOIN public.customers c
    ON c.id = u.customer_id AND c.business_id = u.business_id
  JOIN public.rewards r
    ON r.id = u.reward_id AND r.business_id = u.business_id
  WHERE u.business_id = p_business_id
    AND r.active = true
    AND u.redeemed_at IS NULL
    AND u.expires_at > now();

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_owner_reward_ready_customers(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_owner_reward_ready_customers(uuid) TO authenticated;
