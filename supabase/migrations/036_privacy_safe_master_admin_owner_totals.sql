-- GIFTORA 036: privacy-safe Owner Management overview.
-- Returns aggregate owner account counts only; never exposes owner IDs or profile data.

CREATE OR REPLACE FUNCTION public.giftora_master_admin_owner_totals()
RETURNS TABLE (
  total_owner_accounts bigint,
  owners_with_active_business bigint,
  owners_with_multiple_businesses bigint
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
    )
  FROM public.businesses b
  WHERE b.owner_id IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_master_admin_owner_totals() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.giftora_master_admin_owner_totals() FROM anon;
REVOKE ALL ON FUNCTION public.giftora_master_admin_owner_totals() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_master_admin_owner_totals() TO authenticated;
