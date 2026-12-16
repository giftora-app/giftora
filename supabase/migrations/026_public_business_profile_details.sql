-- GIFTORA: expose the public business details needed on its own QR landing page.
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
    AND COALESCE(b.account_status, 'active') = 'active';
$$;

REVOKE ALL ON FUNCTION public.giftora_public_business(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_public_business(uuid) TO anon, authenticated;
