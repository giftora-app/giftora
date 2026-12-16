-- GIFTORA: keep basic business account status separate from subscriptions/payments.
-- This supports Master Admin suspend/reactivate controls without enabling paid plans.
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS subscription_plan text,
  ADD COLUMN IF NOT EXISTS subscription_start date,
  ADD COLUMN IF NOT EXISTS subscription_end date;

ALTER TABLE public.businesses
  DROP CONSTRAINT IF EXISTS businesses_account_status_check;
ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_account_status_check
  CHECK (account_status IN ('active', 'suspended', 'expired'));

-- Align database reward limits with the shared owner dashboard.
-- Dashboard allows 1-100 validity days and uses singular "Drink" category.
ALTER TABLE public.rewards
  DROP CONSTRAINT IF EXISTS rewards_validity_days_check,
  ADD CONSTRAINT rewards_validity_days_check
    CHECK (validity_days BETWEEN 1 AND 100);

ALTER TABLE public.rewards
  DROP CONSTRAINT IF EXISTS rewards_category_check,
  ADD CONSTRAINT rewards_category_check
    CHECK (category IN ('Food', 'Drink', 'Drinks', 'Discount', 'Special Gift', 'Other'));
