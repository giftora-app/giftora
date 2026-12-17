-- GIFTORA 045: do not expose operational reward/customer details for suspended businesses.
-- The owner dashboard already blocks suspended businesses; this also enforces that rule
-- inside the SECURITY DEFINER RPC so callers cannot bypass the UI.

CREATE OR REPLACE FUNCTION public.giftora_owner_reward_ready_customers(p_business_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.owner_id = auth.uid()
      AND COALESCE(b.account_status, 'active') = 'active'
  ) THEN
    RAISE EXCEPTION 'Business not found, inactive, or not authorized';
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

REVOKE ALL ON FUNCTION public.giftora_owner_reward_ready_customers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.giftora_owner_reward_ready_customers(uuid) TO authenticated;
