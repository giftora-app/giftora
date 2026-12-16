-- GIFTORA: business-scoped verified customer check-in and loyalty data.
CREATE OR REPLACE FUNCTION public.giftora_request_verified_visit(
  p_business_id uuid,
  p_customer_name text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  verified_phone text;
  new_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please verify your mobile number first';
  END IF;

  SELECT u.phone INTO verified_phone
  FROM auth.users u
  WHERE u.id = auth.uid()
    AND u.phone_confirmed_at IS NOT NULL;

  IF verified_phone IS NULL THEN
    RAISE EXCEPTION 'Please verify your mobile number first';
  END IF;

  IF char_length(trim(COALESCE(p_customer_name, ''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Please enter a valid name';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.businesses
    WHERE id = p_business_id
      AND COALESCE(account_status, 'active') = 'active'
  ) THEN
    RAISE EXCEPTION 'Business not found or inactive';
  END IF;

  INSERT INTO public.pending_visits(business_id, customer_name, customer_phone)
  VALUES (p_business_id, trim(p_customer_name), verified_phone)
  RETURNING id INTO new_id;

  RETURN new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_request_verified_visit(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_request_verified_visit(uuid,text) TO authenticated;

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
            'progress', LEAST((SELECT count(*) FROM public.visits v WHERE v.customer_id = c.id AND v.business_id = c.business_id), r.visits_required),
            'eligible', (SELECT count(*) FROM public.visits v WHERE v.customer_id = c.id AND v.business_id = c.business_id) >= r.visits_required,
            'redeemed_count', (SELECT count(*) FROM public.reward_redemptions rr WHERE rr.customer_id = c.id AND rr.reward_id = r.id AND rr.business_id = c.business_id)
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
