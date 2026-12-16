-- GIFTORA: prevent business owners from changing platform-controlled fields.
-- Owners may edit their business profile, but cannot transfer ownership,
-- reactivate/suspend accounts, or alter subscription fields themselves.

CREATE OR REPLACE FUNCTION public.giftora_protect_business_platform_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_giftora_master_admin() THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.owner_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'You can only create a business for your own account';
    END IF;
    IF COALESCE(NEW.account_status, 'active') <> 'active'
       OR NEW.subscription_plan IS NOT NULL
       OR NEW.subscription_start IS NOT NULL
       OR NEW.subscription_end IS NOT NULL THEN
      RAISE EXCEPTION 'Platform account and subscription fields are managed by GIFTORA';
    END IF;
    NEW.account_status := 'active';
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.account_status IS DISTINCT FROM OLD.account_status
     OR NEW.subscription_plan IS DISTINCT FROM OLD.subscription_plan
     OR NEW.subscription_start IS DISTINCT FROM OLD.subscription_start
     OR NEW.subscription_end IS DISTINCT FROM OLD.subscription_end
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only Master Admin can change ownership or platform account settings';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS giftora_protect_business_platform_fields ON public.businesses;
CREATE TRIGGER giftora_protect_business_platform_fields
BEFORE INSERT OR UPDATE ON public.businesses
FOR EACH ROW
EXECUTE FUNCTION public.giftora_protect_business_platform_fields();

REVOKE ALL ON FUNCTION public.giftora_protect_business_platform_fields() FROM PUBLIC, anon, authenticated;
