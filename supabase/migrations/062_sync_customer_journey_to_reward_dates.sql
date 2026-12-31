-- GIFTORA 062: keep existing and future customer journey expiry aligned
-- with the same active reward date shown in the Owner dashboard.
-- No visits, boxes, unlocks or redemption history are changed.

CREATE OR REPLACE FUNCTION public.giftora_sync_customer_journey_reward_dates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_business uuid;
  target_end_date date;
BEGIN
  target_business := COALESCE(NEW.business_id, OLD.business_id);

  SELECT r.end_date
    INTO target_end_date
  FROM public.rewards r
  WHERE r.business_id = target_business
    AND r.active = true
  ORDER BY r.visits_required ASC
  LIMIT 1;

  IF target_end_date IS NOT NULL THEN
    UPDATE public.customer_reward_journeys j
    SET expires_at = (target_end_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' - interval '1 second'
    WHERE j.business_id = target_business
      AND j.expires_at IS DISTINCT FROM
          ((target_end_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' - interval '1 second');
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS giftora_sync_journey_dates_after_reward_change ON public.rewards;
CREATE TRIGGER giftora_sync_journey_dates_after_reward_change
AFTER INSERT OR UPDATE OF active, start_date, end_date, visits_required
ON public.rewards
FOR EACH ROW
EXECUTE FUNCTION public.giftora_sync_customer_journey_reward_dates();

-- Repair already-open and expired journeys created before the reward-date
-- synchronization was consistently applied. Preserve their original start
-- date and visit baseline; only correct the expiry timestamp.
WITH selected_reward AS (
  SELECT DISTINCT ON (r.business_id)
    r.business_id,
    r.end_date
  FROM public.rewards r
  WHERE r.active = true
    AND r.end_date IS NOT NULL
  ORDER BY r.business_id, r.visits_required ASC
)
UPDATE public.customer_reward_journeys j
SET expires_at = (sr.end_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' - interval '1 second'
FROM selected_reward sr
WHERE sr.business_id = j.business_id
  AND j.expires_at IS DISTINCT FROM
      ((sr.end_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' - interval '1 second');

REVOKE ALL ON FUNCTION public.giftora_sync_customer_journey_reward_dates() FROM PUBLIC, anon, authenticated;
