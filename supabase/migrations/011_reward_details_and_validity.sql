-- GIFTORA reward details and customer search support.
ALTER TABLE public.rewards
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Other',
  ADD COLUMN IF NOT EXISTS validity_days integer NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS terms_conditions text;

ALTER TABLE public.rewards
  DROP CONSTRAINT IF EXISTS rewards_category_check,
  ADD CONSTRAINT rewards_category_check CHECK (category IN ('Food', 'Drinks', 'Discount', 'Special Gift', 'Other')),
  DROP CONSTRAINT IF EXISTS rewards_validity_days_check,
  ADD CONSTRAINT rewards_validity_days_check CHECK (validity_days BETWEEN 1 AND 90);
