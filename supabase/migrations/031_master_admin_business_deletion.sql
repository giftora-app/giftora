-- GIFTORA: allow only Master Admin to permanently remove a business and its records.
-- The owner login/auth account is deliberately retained.
CREATE OR REPLACE FUNCTION public.delete_giftora_business(p_business_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_giftora_master_admin() THEN
    RAISE EXCEPTION 'Only GIFTORA Master Admin can delete a business';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.businesses WHERE id = p_business_id
  ) THEN
    RAISE EXCEPTION 'Business not found';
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
