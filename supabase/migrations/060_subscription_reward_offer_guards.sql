-- GIFTORA 060: complete operational subscription guards and hide expired QR entry points.
BEGIN;

-- QR lookup no longer exposes businesses whose new subscription has not started or has expired.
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

-- Expired subscriptions cannot create, edit or remove reward/offer definitions.
CREATE OR REPLACE FUNCTION public.giftora_guard_subscription_configuration()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE business_key uuid;
BEGIN
  business_key := CASE WHEN TG_OP = 'DELETE' THEN OLD.business_id ELSE NEW.business_id END;
  IF NOT public.giftora_subscription_is_enabled(business_key) THEN
    RAISE EXCEPTION 'Giftora subscription is inactive or expired. Renew to manage rewards and offers.';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.giftora_guard_subscription_configuration() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS giftora_subscription_guard_rewards ON public.rewards;
CREATE TRIGGER giftora_subscription_guard_rewards
BEFORE INSERT OR UPDATE OR DELETE ON public.rewards
FOR EACH ROW EXECUTE FUNCTION public.giftora_guard_subscription_configuration();

DROP TRIGGER IF EXISTS giftora_subscription_guard_business_offers ON public.business_offers;
CREATE TRIGGER giftora_subscription_guard_business_offers
BEFORE INSERT OR UPDATE OR DELETE ON public.business_offers
FOR EACH ROW EXECUTE FUNCTION public.giftora_guard_subscription_configuration();

COMMIT;
