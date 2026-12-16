-- GIFTORA: align database reward limits with the shared owner dashboard.
-- Dashboard allows 1-100 validity days and uses singular "Drink" category.
ALTER TABLE public.rewards
  DROP CONSTRAINT IF EXISTS rewards_validity_days_check,
  ADD CONSTRAINT rewards_validity_days_check
    CHECK (validity_days BETWEEN 1 AND 100);

ALTER TABLE public.rewards
  DROP CONSTRAINT IF EXISTS rewards_category_check,
  ADD CONSTRAINT rewards_category_check
    CHECK (category IN ('Food', 'Drink', 'Drinks', 'Discount', 'Special Gift', 'Other'));
