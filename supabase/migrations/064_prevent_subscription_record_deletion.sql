-- GIFTORA 064: prevent deleting subscription rows to reset trial history.
-- Business deletion via the existing businesses -> subscription FK cascade remains allowed.
BEGIN;

CREATE OR REPLACE FUNCTION public.giftora_prevent_subscription_row_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- During a parent business cascade the business row is already gone.
  -- Otherwise keep the subscription record so trial history cannot be erased.
  IF EXISTS (
    SELECT 1 FROM public.businesses b WHERE b.id = OLD.business_id
  ) THEN
    RAISE EXCEPTION 'Subscription records cannot be deleted while the business exists';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS giftora_subscription_no_delete
  ON public.business_subscriptions;
CREATE TRIGGER giftora_subscription_no_delete
  BEFORE DELETE ON public.business_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.giftora_prevent_subscription_row_delete();

REVOKE ALL ON FUNCTION public.giftora_prevent_subscription_row_delete()
  FROM PUBLIC, anon, authenticated;

COMMIT;
