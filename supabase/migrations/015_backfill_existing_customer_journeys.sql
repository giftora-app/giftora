-- GIFTORA: start challenge timers for customers who registered before migration 014.
-- Use the customer's original registration timestamp; do not reset existing journeys.
INSERT INTO public.customer_reward_journeys (
  business_id, customer_id, started_at, expires_at, visits_at_start, validity_days
)
SELECT
  c.business_id,
  c.id,
  c.created_at,
  c.created_at + make_interval(days => COALESCE((
    SELECT r.validity_days
    FROM public.rewards r
    WHERE r.business_id = c.business_id
      AND r.active = true
    ORDER BY r.visits_required ASC
    LIMIT 1
  ), 15)),
  0,
  COALESCE((
    SELECT r.validity_days
    FROM public.rewards r
    WHERE r.business_id = c.business_id
      AND r.active = true
    ORDER BY r.visits_required ASC
    LIMIT 1
  ), 15)
FROM public.customers c
ON CONFLICT (business_id, customer_id) DO NOTHING;
