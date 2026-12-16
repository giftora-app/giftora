-- GIFTORA: expose each business's optional social/review links on its public QR page.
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
    'instagram_url', b.instagram_url,
    'google_reviews_url', b.google_reviews_url
  )
  FROM public.businesses b
  WHERE b.id = p_business_id
    AND COALESCE(b.account_status, 'active') = 'active';
$$;

GRANT EXECUTE ON FUNCTION public.giftora_public_business(uuid) TO anon, authenticated;
