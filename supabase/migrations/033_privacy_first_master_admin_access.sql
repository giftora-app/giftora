-- GIFTORA 033: privacy-first Master Admin access.
-- Owners retain their own business-scoped SELECT policies from migration 009.
-- Master Admin receives aggregate platform totals only, not individual customer records.

DROP POLICY IF EXISTS "Master admin can read all customers" ON public.customers;
DROP POLICY IF EXISTS "Master admin can read all visits" ON public.visits;
DROP POLICY IF EXISTS "Master admin can read all reward redemptions" ON public.reward_redemptions;

CREATE OR REPLACE FUNCTION public.giftora_master_admin_platform_totals()
RETURNS TABLE(customer_count bigint, visit_count bigint, redemption_count bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_giftora_master_admin() THEN
    RAISE EXCEPTION 'Master Admin access required';
  END IF;

  RETURN QUERY
  SELECT
    (SELECT count(*) FROM public.customers),
    (SELECT count(*) FROM public.visits),
    (SELECT count(*) FROM public.reward_redemptions);
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_master_admin_platform_totals() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.giftora_master_admin_platform_totals() FROM anon;
REVOKE ALL ON FUNCTION public.giftora_master_admin_platform_totals() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_master_admin_platform_totals() TO authenticated;
