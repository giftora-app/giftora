-- GIFTORA 063: enforce one-time trial start at database level.
-- Does not alter existing subscription rows or customer/business data.
BEGIN;

CREATE OR REPLACE FUNCTION public.giftora_guard_subscription_trial_once()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.trial_started_at IS NOT NULL
       AND (
         NEW.trial_started_at IS DISTINCT FROM OLD.trial_started_at
         OR NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at
       ) THEN
      RAISE EXCEPTION 'A business trial can only be started once and cannot be reset';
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

DROP TRIGGER IF EXISTS giftora_subscription_trial_once_guard
  ON public.business_subscriptions;
CREATE TRIGGER giftora_subscription_trial_once_guard
  BEFORE INSERT OR UPDATE ON public.business_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.giftora_guard_subscription_trial_once();

REVOKE ALL ON FUNCTION public.giftora_guard_subscription_trial_once() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.giftora_guard_subscription_trial_once() FROM anon, authenticated;

COMMIT;
