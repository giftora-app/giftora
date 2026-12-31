-- GIFTORA: block QR check-ins and visit approvals outside the active reward date window.
-- Uses India business date so an offer ending today remains valid through today.
-- Existing customer, visit, reward and redemption history is untouched.

CREATE OR REPLACE FUNCTION public.giftora_enforce_active_reward_dates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  business_key uuid;
  business_day date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  business_key := NEW.business_id;

  -- Preserve legacy behavior for businesses that have not configured any active reward.
  IF EXISTS (
    SELECT 1
    FROM public.rewards r
    WHERE r.business_id = business_key
      AND r.active = true
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.rewards r
    WHERE r.business_id = business_key
      AND r.active = true
      AND (r.start_date IS NULL OR r.start_date <= business_day)
      AND (r.end_date IS NULL OR r.end_date >= business_day)
  ) THEN
    RAISE EXCEPTION 'Reward offer is not currently valid. QR check-in and visit approval are closed.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS giftora_guard_pending_visit_reward_dates ON public.pending_visits;
CREATE TRIGGER giftora_guard_pending_visit_reward_dates
BEFORE INSERT ON public.pending_visits
FOR EACH ROW
EXECUTE FUNCTION public.giftora_enforce_active_reward_dates();

-- This second guard is deliberately independent of the owner UI and RPC.
-- It also blocks approval of a request that was created before expiry but is
-- still pending when the reward date window closes.
DROP TRIGGER IF EXISTS giftora_guard_visit_reward_dates ON public.visits;
CREATE TRIGGER giftora_guard_visit_reward_dates
BEFORE INSERT ON public.visits
FOR EACH ROW
EXECUTE FUNCTION public.giftora_enforce_active_reward_dates();

REVOKE ALL ON FUNCTION public.giftora_enforce_active_reward_dates() FROM PUBLIC, anon, authenticated;
