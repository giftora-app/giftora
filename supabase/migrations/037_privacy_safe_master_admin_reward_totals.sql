-- GIFTORA 037: privacy-safe aggregate reward statistics for Master Admin.
-- No individual reward definitions, business names, or redemption records are returned.

CREATE OR REPLACE FUNCTION public.giftora_master_admin_reward_totals()
RETURNS TABLE (
  total_rewards bigint,
  active_rewards bigint,
  total_redemptions bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_giftora_master_admin() THEN
    RAISE EXCEPTION 'Master Admin access required';
  END IF;

  RETURN QUERY
  SELECT
    (SELECT COUNT(*)::bigint FROM public.rewards),
    (SELECT COUNT(*)::bigint FROM public.rewards WHERE active = true),
    (SELECT COUNT(*)::bigint FROM public.reward_redemptions);
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_master_admin_reward_totals() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.giftora_master_admin_reward_totals() FROM anon;
REVOKE ALL ON FUNCTION public.giftora_master_admin_reward_totals() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_master_admin_reward_totals() TO authenticated;
