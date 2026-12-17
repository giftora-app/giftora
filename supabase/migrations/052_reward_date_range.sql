-- GIFTORA 052: optional reward availability dates.
BEGIN;
ALTER TABLE public.rewards
  ADD COLUMN IF NOT EXISTS start_date date,
  ADD COLUMN IF NOT EXISTS end_date date;
ALTER TABLE public.rewards
  DROP CONSTRAINT IF EXISTS rewards_date_range_check;
ALTER TABLE public.rewards
  ADD CONSTRAINT rewards_date_range_check
  CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date);
COMMIT;
