-- GIFTORA 049: synchronize the customer reward-cycle baseline from actual redemptions.
-- Fixes legacy journeys whose visits_at_start was not advanced at redemption.
-- Applies to every business/customer; lifetime visits and owner history remain unchanged.

BEGIN;

-- Backfill existing journeys from each customer's latest actual reward redemption.
WITH latest_redemption AS (
  SELECT DISTINCT ON (rr.business_id, rr.customer_id)
    rr.business_id,
    rr.customer_id,
    rr.redeemed_at,
    rr.visits_at_redemption,
    COALESCE(r.validity_days, 15) AS validity_days
  FROM public.reward_redemptions rr
  LEFT JOIN public.rewards r
    ON r.id = rr.reward_id
   AND r.business_id = rr.business_id
  ORDER BY rr.business_id, rr.customer_id, rr.redeemed_at DESC, rr.id DESC
)
UPDATE public.customer_reward_journeys j
SET visits_at_start = lr.visits_at_redemption,
    started_at = lr.redeemed_at,
    expires_at = lr.redeemed_at + make_interval(days => lr.validity_days),
    validity_days = lr.validity_days
FROM latest_redemption lr
WHERE j.business_id = lr.business_id
  AND j.customer_id = lr.customer_id
  AND (
    j.visits_at_start IS DISTINCT FROM lr.visits_at_redemption
    OR j.started_at < lr.redeemed_at
  );

-- Keep the baseline correct for every future reward redemption.
CREATE OR REPLACE FUNCTION public.giftora_sync_journey_after_redemption()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  reward_days integer;
BEGIN
  SELECT COALESCE(r.validity_days, 15)
  INTO reward_days
  FROM public.rewards r
  WHERE r.id = NEW.reward_id
    AND r.business_id = NEW.business_id;

  reward_days := COALESCE(reward_days, 15);

  UPDATE public.customer_reward_journeys
  SET visits_at_start = NEW.visits_at_redemption,
      started_at = NEW.redeemed_at,
      expires_at = NEW.redeemed_at + make_interval(days => reward_days),
      validity_days = reward_days
  WHERE business_id = NEW.business_id
    AND customer_id = NEW.customer_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS giftora_sync_journey_after_redemption
ON public.reward_redemptions;

CREATE TRIGGER giftora_sync_journey_after_redemption
AFTER INSERT ON public.reward_redemptions
FOR EACH ROW
EXECUTE FUNCTION public.giftora_sync_journey_after_redemption();

COMMIT;
