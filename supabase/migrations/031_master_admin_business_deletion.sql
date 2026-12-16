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
