-- GIFTORA 065: automatically start the default 3-day trial for new businesses.
-- Master Admin may adjust the trial end date to apply a custom duration, but cannot reset its start.
BEGIN;

CREATE OR REPLACE FUNCTION public.giftora_initialize_business_subscription()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  trial_start timestamptz := now();
BEGIN
  INSERT INTO public.business_subscriptions(
    business_id, status, trial_days, trial_started_at, trial_ends_at,
    price_inr, billing_cycle
  )
  VALUES (
    NEW.id, 'trial', 3, trial_start, trial_start + interval '3 days',
    0, 'monthly'
  )
  ON CONFLICT (business_id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- A trial start can never be reset. Only Master Admin may adjust the end
-- timestamp to apply a configured custom trial duration.
CREATE OR REPLACE FUNCTION public.giftora_guard_subscription_trial_once()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.trial_started_at IS NOT NULL
       AND NEW.trial_started_at IS DISTINCT FROM OLD.trial_started_at THEN
      RAISE EXCEPTION 'A business trial start cannot be reset';
    END IF;

    IF OLD.trial_started_at IS NOT NULL
       AND NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at
       AND NOT public.is_giftora_master_admin() THEN
      RAISE EXCEPTION 'Only Master Admin can adjust the trial duration';
    END IF;

    IF NEW.status = 'trial' AND OLD.status <> 'trial'
       AND OLD.trial_started_at IS NOT NULL THEN
      RAISE EXCEPTION 'This business has already used its free trial';
    END IF;
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.status = 'trial' AND (
      NEW.trial_started_at IS NULL OR NEW.trial_ends_at IS NULL
    ) THEN
      RAISE EXCEPTION 'A trial must have valid start and end timestamps';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_guard_subscription_trial_once()
  FROM PUBLIC, anon, authenticated;

COMMIT;
