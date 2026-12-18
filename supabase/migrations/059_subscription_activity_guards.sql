-- GIFTORA 059: enforce subscription access for new businesses without changing legacy accounts.
-- Existing businesses receive no subscription row and continue exactly as before.
BEGIN;

CREATE OR REPLACE FUNCTION public.giftora_subscription_is_enabled(p_business_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM public.business_subscriptions s WHERE s.business_id = p_business_id
    ) THEN true
    ELSE EXISTS (
      SELECT 1
      FROM public.business_subscriptions s
      WHERE s.business_id = p_business_id
        AND (
          s.status = 'free'
          OR (s.status = 'trial' AND s.trial_ends_at IS NOT NULL AND s.trial_ends_at > now())
          OR (s.status = 'active' AND (s.current_period_end IS NULL OR s.current_period_end > now()))
        )
    )
  END;
$$;
REVOKE ALL ON FUNCTION public.giftora_subscription_is_enabled(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_subscription_is_enabled(uuid) TO service_role;

-- New business registrations start in a blocked/not-started state. Existing businesses
-- are intentionally not backfilled, so their current service remains unchanged.
CREATE OR REPLACE FUNCTION public.giftora_initialize_business_subscription()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.business_subscriptions(business_id, status, trial_days, price_inr, billing_cycle)
  VALUES (NEW.id, 'not_started', 3, 499, 'monthly')
  ON CONFLICT (business_id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.giftora_initialize_business_subscription() FROM PUBLIC;
DROP TRIGGER IF EXISTS giftora_initialize_business_subscription ON public.businesses;
CREATE TRIGGER giftora_initialize_business_subscription
AFTER INSERT ON public.businesses
FOR EACH ROW EXECUTE FUNCTION public.giftora_initialize_business_subscription();

-- Database-level guards protect both the normal UI and direct RPC/table calls.
CREATE OR REPLACE FUNCTION public.giftora_guard_subscription_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE business_key uuid;
BEGIN
  business_key := CASE WHEN TG_OP = 'DELETE' THEN OLD.business_id ELSE NEW.business_id END;
  IF NOT public.giftora_subscription_is_enabled(business_key) THEN
    RAISE EXCEPTION 'Giftora subscription is inactive or expired. Renew to continue.';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.giftora_guard_subscription_activity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS giftora_subscription_guard_pending_visits ON public.pending_visits;
CREATE TRIGGER giftora_subscription_guard_pending_visits
BEFORE INSERT ON public.pending_visits
FOR EACH ROW EXECUTE FUNCTION public.giftora_guard_subscription_activity();

DROP TRIGGER IF EXISTS giftora_subscription_guard_visits ON public.visits;
CREATE TRIGGER giftora_subscription_guard_visits
BEFORE INSERT ON public.visits
FOR EACH ROW EXECUTE FUNCTION public.giftora_guard_subscription_activity();

DROP TRIGGER IF EXISTS giftora_subscription_guard_redemptions ON public.reward_redemptions;
CREATE TRIGGER giftora_subscription_guard_redemptions
BEFORE INSERT ON public.reward_redemptions
FOR EACH ROW EXECUTE FUNCTION public.giftora_guard_subscription_activity();

COMMIT;
