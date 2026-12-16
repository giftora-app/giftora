-- GIFTORA: customer reward progress resets after each redemption.
CREATE OR REPLACE FUNCTION public.giftora_customer_business_data(p_business_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, auth
AS $$
DECLARE
  verified_phone text;
  result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please login first';
  END IF;

  SELECT u.phone INTO verified_phone
  FROM auth.users u
  WHERE u.id = auth.uid()
    AND u.phone_confirmed_at IS NOT NULL;

  IF verified_phone IS NULL THEN
    RAISE EXCEPTION 'Please verify your mobile number first';
  END IF;

  SELECT jsonb_build_object(
    'phone', verified_phone,
    'business', (
      SELECT jsonb_build_object(
        'business_id', c.business_id,
        'business_name', b.business_name,
        'logo_url', b.logo_url,
        'total_visits', (SELECT count(*) FROM public.visits v WHERE v.customer_id = c.id AND v.business_id = c.business_id),
        'last_visit', (SELECT max(v.visit_date) FROM public.visits v WHERE v.customer_id = c.id AND v.business_id = c.business_id),
        'visit_history', COALESCE((
          SELECT jsonb_agg(h.visit_date ORDER BY h.visit_date DESC)
          FROM (
            SELECT v.visit_date FROM public.visits v
            WHERE v.customer_id = c.id AND v.business_id = c.business_id
            ORDER BY v.visit_date DESC LIMIT 20
          ) h
        ), '[]'::jsonb),
        'rewards', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', r.id,
            'reward_name', r.reward_name,
            'description', r.description,
            'visits_required', r.visits_required,
            'progress', LEAST(GREATEST(
              (SELECT count(*) FROM public.visits v WHERE v.customer_id = c.id AND v.business_id = c.business_id)
              - COALESCE((
                SELECT rr.visits_at_redemption
                FROM public.reward_redemptions rr
                WHERE rr.customer_id = c.id
                  AND rr.reward_id = r.id
                  AND rr.business_id = c.business_id
                ORDER BY rr.redeemed_at DESC
                LIMIT 1
              ), 0),
              0
            ), r.visits_required),
            'eligible', (
              (SELECT count(*) FROM public.visits v WHERE v.customer_id = c.id AND v.business_id = c.business_id)
              - COALESCE((
                SELECT rr.visits_at_redemption
                FROM public.reward_redemptions rr
                WHERE rr.customer_id = c.id
                  AND rr.reward_id = r.id
                  AND rr.business_id = c.business_id
                ORDER BY rr.redeemed_at DESC
                LIMIT 1
              ), 0)
            ) >= r.visits_required,
            'redeemed_count', (
              SELECT count(*) FROM public.reward_redemptions rr
              WHERE rr.customer_id = c.id AND rr.reward_id = r.id AND rr.business_id = c.business_id
            )
          ))
          FROM public.rewards r
          WHERE r.business_id = c.business_id AND r.active = true
        ), '[]'::jsonb)
      )
      FROM public.customers c
      JOIN public.businesses b ON b.id = c.business_id
      WHERE c.business_id = p_business_id
        AND regexp_replace(COALESCE(c.phone, ''), '[^0-9]', '', 'g') =
            regexp_replace(verified_phone, '[^0-9]', '', 'g')
        AND COALESCE(b.account_status, 'active') = 'active'
      ORDER BY c.created_at ASC
      LIMIT 1
    )
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_customer_business_data(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_customer_business_data(uuid) TO authenticated;
