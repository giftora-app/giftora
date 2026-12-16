-- GIFTORA: clean up multiple still-active unlocks created by the older trigger.
-- Keep the newest active unlock for each business/customer/reward combination.
WITH ranked_active_unlocks AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY business_id, customer_id, reward_id
      ORDER BY unlocked_at DESC, id DESC
    ) AS position
  FROM public.customer_reward_unlocks
  WHERE redeemed_at IS NULL
    AND expires_at > now()
)
UPDATE public.customer_reward_unlocks u
SET expires_at = now()
FROM ranked_active_unlocks ranked
WHERE u.id = ranked.id
  AND ranked.position > 1;
