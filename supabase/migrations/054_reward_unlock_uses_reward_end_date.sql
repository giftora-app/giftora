-- GIFTORA 054: use the configured reward end date for customer reward unlock expiry.
-- This keeps the customer reward countdown and redemption validity aligned
-- with the dates configured by the business owner.
BEGIN;

CREATE OR REPLACE FUNCTION public.giftora_record_reward_unlock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  total_visits integer;
  baseline integer;
  reward_expires_at timestamptz;
BEGIN
  SELECT count(*)::integer INTO total_visits
  FROM public.visits v
  WHERE v.customer_id = NEW.customer_id
    AND v.business_id = NEW.business_id;

  FOR r IN
    SELECT id, visits_required, validity_days, end_date
    FROM public.rewards
    WHERE business_id = NEW.business_id
      AND active = true
  LOOP
    SELECT COALESCE((
      SELECT rr.visits_at_redemption
      FROM public.reward_redemptions rr
      WHERE rr.customer_id = NEW.customer_id
        AND rr.reward_id = r.id
        AND rr.business_id = NEW.business_id
      ORDER BY rr.redeemed_at DESC
      LIMIT 1
    ), 0) INTO baseline;

    IF total_visits - baseline >= r.visits_required THEN
      reward_expires_at := CASE
        WHEN r.end_date IS NOT NULL
          THEN (r.end_date + 1)::timestamp - interval '1 second'
        ELSE now() + make_interval(days => r.validity_days)
      END;

      INSERT INTO public.customer_reward_unlocks(
        business_id, customer_id, reward_id, visits_at_unlock, unlocked_at, expires_at
      )
      VALUES (
        NEW.business_id, NEW.customer_id, r.id, total_visits, now(), reward_expires_at
      )
      ON CONFLICT(customer_id, reward_id, visits_at_unlock) DO NOTHING;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

-- Bring existing, currently redeemable unlocks in line with the owner's end date.
UPDATE public.customer_reward_unlocks u
SET expires_at = (r.end_date + 1)::timestamp - interval '1 second'
FROM public.rewards r
WHERE r.id = u.reward_id
  AND r.business_id = u.business_id
  AND r.active = true
  AND r.end_date IS NOT NULL
  AND u.redeemed_at IS NULL
  AND u.expires_at > now();

COMMIT;
