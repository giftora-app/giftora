-- GIFTORA: prevent repeated unlock rows for the same reward in one challenge cycle.
-- Reward expiry remains controlled by that reward's own validity_days setting.
CREATE OR REPLACE FUNCTION public.giftora_record_reward_unlock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  reward_row record;
  total_visits integer;
  journey_row public.customer_reward_journeys%ROWTYPE;
BEGIN
  -- Serialize concurrent approved visits for the same customer/business.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(NEW.business_id::text || ':' || NEW.customer_id::text, 0)
  );

  SELECT *
  INTO journey_row
  FROM public.customer_reward_journeys
  WHERE customer_id = NEW.customer_id
    AND business_id = NEW.business_id
  FOR UPDATE;

  IF NOT FOUND OR now() >= journey_row.expires_at THEN
    RETURN NEW;
  END IF;

  SELECT count(*)::integer
  INTO total_visits
  FROM public.visits v
  WHERE v.customer_id = NEW.customer_id
    AND v.business_id = NEW.business_id;

  FOR reward_row IN
    SELECT r.id, r.visits_required, r.validity_days
    FROM public.rewards r
    WHERE r.business_id = NEW.business_id
      AND r.active = true
  LOOP
    IF total_visits - journey_row.visits_at_start >= reward_row.visits_required
       AND NOT EXISTS (
         SELECT 1
         FROM public.customer_reward_unlocks u
         WHERE u.business_id = NEW.business_id
           AND u.customer_id = NEW.customer_id
           AND u.reward_id = reward_row.id
           AND u.redeemed_at IS NULL
           AND u.visits_at_unlock > journey_row.visits_at_start
       )
    THEN
      INSERT INTO public.customer_reward_unlocks (
        business_id,
        customer_id,
        reward_id,
        visits_at_unlock,
        unlocked_at,
        expires_at
      )
      VALUES (
        NEW.business_id,
        NEW.customer_id,
        reward_row.id,
        total_visits,
        now(),
        now() + make_interval(days => reward_row.validity_days)
      )
      ON CONFLICT (customer_id, reward_id, visits_at_unlock) DO NOTHING;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_record_reward_unlock() FROM PUBLIC, anon, authenticated;
