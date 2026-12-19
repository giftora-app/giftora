-- Add per-business custom pricing to Giftora manual subscription assignment.
-- Existing subscriptions and loyalty data are preserved.

ALTER TABLE public.giftora_business_subscriptions
  ADD COLUMN IF NOT EXISTS custom_price_inr numeric(10,2);

ALTER TABLE public.giftora_business_subscriptions
  DROP CONSTRAINT IF EXISTS giftora_business_subscriptions_custom_price_check;

ALTER TABLE public.giftora_business_subscriptions
  ADD CONSTRAINT giftora_business_subscriptions_custom_price_check
  CHECK (custom_price_inr IS NULL OR custom_price_inr >= 0);

DROP FUNCTION IF EXISTS public.giftora_admin_assign_subscription(uuid, integer, boolean, text, text);

CREATE OR REPLACE FUNCTION public.giftora_admin_assign_subscription(
  p_business_id uuid,
  p_duration_days integer,
  p_is_lifetime boolean DEFAULT false,
  p_status text DEFAULT 'active',
  p_admin_note text DEFAULT NULL,
  p_custom_price_inr numeric DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_giftora_master_admin() THEN
    RAISE EXCEPTION 'Master Admin access required';
  END IF;
  IF p_status NOT IN ('active','free','suspended') THEN
    RAISE EXCEPTION 'Invalid subscription status';
  END IF;
  IF p_is_lifetime IS NOT TRUE AND (p_duration_days IS NULL OR p_duration_days < 1) THEN
    RAISE EXCEPTION 'Duration must be at least one day';
  END IF;
  IF p_status = 'active' AND (p_custom_price_inr IS NULL OR p_custom_price_inr <= 0) THEN
    RAISE EXCEPTION 'Custom price must be greater than zero for paid access';
  END IF;
  IF p_custom_price_inr IS NOT NULL AND p_custom_price_inr < 0 THEN
    RAISE EXCEPTION 'Custom price cannot be negative';
  END IF;

  UPDATE public.giftora_business_subscriptions
  SET status = 'expired', updated_at = now()
  WHERE business_id = p_business_id
    AND status IN ('trial','active','free');

  INSERT INTO public.giftora_business_subscriptions (
    business_id, status, starts_at, ends_at, is_lifetime,
    assigned_by, admin_note, custom_price_inr
  )
  VALUES (
    p_business_id, p_status, now(),
    CASE WHEN p_is_lifetime THEN NULL ELSE now() + make_interval(days => p_duration_days) END,
    p_is_lifetime, auth.uid(),
    NULLIF(trim(coalesce(p_admin_note, '')), ''),
    CASE WHEN p_status = 'active' THEN p_custom_price_inr ELSE NULL END
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_admin_assign_subscription(uuid, integer, boolean, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.giftora_admin_assign_subscription(uuid, integer, boolean, text, text, numeric) TO authenticated;
