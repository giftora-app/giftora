-- GIFTORA: read-only verification after running 032_consolidated_pending_database_fixes.sql
-- This file does not change any data or settings.

-- 1) Required functions must exist.
SELECT
  to_regprocedure('public.giftora_customer_pin_login(uuid,text,text)') IS NOT NULL AS customer_pin_login_exists,
  to_regprocedure('public.giftora_customer_journey_status(uuid,text,text)') IS NOT NULL AS journey_status_exists,
  to_regprocedure('public.giftora_owner_reward_ready_customers(uuid)') IS NOT NULL AS owner_reward_queue_exists,
  to_regprocedure('public.giftora_record_reward_unlock()') IS NOT NULL AS reward_unlock_trigger_function_exists,
  to_regprocedure('public.giftora_public_business(uuid)') IS NOT NULL AS public_business_exists,
  to_regprocedure('public.giftora_process_pending_visit(uuid,boolean,numeric)') IS NOT NULL AS process_visit_exists,
  to_regprocedure('public.giftora_owner_set_customer_pin(uuid,text)') IS NOT NULL AS set_customer_pin_exists,
  to_regprocedure('public.giftora_redeem_customer_reward(uuid,uuid)') IS NOT NULL AS redeem_reward_exists,
  to_regprocedure('public.giftora_request_visit(uuid,text,text)') IS NOT NULL AS request_visit_exists,
  to_regprocedure('public.delete_giftora_business(uuid)') IS NOT NULL AS master_admin_delete_exists;

-- 2) Business status and subscription-related columns (no payment setup is enabled here).
SELECT column_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'businesses'
  AND column_name IN ('account_status','subscription_plan','subscription_start','subscription_end')
ORDER BY column_name;

-- 3) Reward constraints must allow 1-100 days and the current dashboard categories.
SELECT conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.rewards'::regclass
  AND conname IN ('rewards_validity_days_check','rewards_category_check')
ORDER BY conname;

-- 4) Reward unlock trigger must be installed and enabled.
SELECT tgname, tgenabled
FROM pg_trigger
WHERE tgrelid = 'public.visits'::regclass
  AND tgname = 'giftora_reward_unlock_after_visit'
  AND NOT tgisinternal;

-- 5) Check for active duplicate unlocks; expected result is zero.
SELECT count(*) AS duplicate_active_unlock_groups
FROM (
  SELECT business_id, customer_id, reward_id
  FROM public.customer_reward_unlocks
  WHERE redeemed_at IS NULL AND expires_at > now()
  GROUP BY business_id, customer_id, reward_id
  HAVING count(*) > 1
) duplicates;

-- 6) Confirm logo bucket exists.
SELECT id, name, public
FROM storage.buckets
WHERE id = 'business-logos';
