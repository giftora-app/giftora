-- GIFTORA 060: hide expired or not-yet-started businesses from public QR entry.
-- Existing reward/offer management remains available to owners so they can
-- maintain or deactivate their configuration even while a subscription is inactive.
BEGIN;

CREATE OR REPLACE FUNCTION public.giftora_public_business(p_business_id uuid)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', b.id,
    'business_name', b.business_name,
    'logo_url', b.logo_url,
    'address', b.address,
    'phone', b.phone,
    'opening_hours', b.opening_hours,
    'instagram_url', b.instagram_url,
    'google_reviews_url', b.google_reviews_url
  )
  FROM public.businesses b
  WHERE b.id = p_business_id
    AND COALESCE(b.account_status, 'active') = 'active'
    AND public.giftora_subscription_is_enabled(b.id);
$$;

REVOKE ALL ON FUNCTION public.giftora_public_business(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_public_business(uuid) TO anon, authenticated;

COMMIT;
