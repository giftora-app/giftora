-- GIFTORA 043: expand privacy-safe owner overview with inactive-owner count.
-- Only aggregate counts are returned. No owner IDs or personal details are exposed.

DROP FUNCTION IF EXISTS public.giftora_master_admin_owner_totals();

CREATE FUNCTION public.giftora_master_admin_owner_totals()
RETURNS TABLE (
  total_owner_accounts bigint,
  owners_with_active_business bigint,
  owners_with_multiple_businesses bigint,
  owners_without_active_business bigint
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
    COUNT(DISTINCT b.owner_id)::bigint,
    COUNT(DISTINCT b.owner_id) FILTER (
      WHERE COALESCE(b.account_status, 'active') = 'active'
    )::bigint,
    (
      SELECT COUNT(*)::bigint
      FROM (
        SELECT b2.owner_id
        FROM public.businesses b2
        WHERE b2.owner_id IS NOT NULL
        GROUP BY b2.owner_id
        HAVING COUNT(*) > 1
      ) AS multi_business_owners
    ),
    (
      SELECT COUNT(*)::bigint
      FROM (
        SELECT b3.owner_id
        FROM public.businesses b3
        WHERE b3.owner_id IS NOT NULL
        GROUP BY b3.owner_id
        HAVING BOOL_AND(COALESCE(b3.account_status, 'active') <> 'active')
      ) AS inactive_business_owners
    )
  FROM public.businesses b
  WHERE b.owner_id IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_master_admin_owner_totals() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.giftora_master_admin_owner_totals() FROM anon;
REVOKE ALL ON FUNCTION public.giftora_master_admin_owner_totals() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_master_admin_owner_totals() TO authenticated;
