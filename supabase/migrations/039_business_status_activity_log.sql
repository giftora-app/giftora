-- GIFTORA 039: audit business account status changes
CREATE OR REPLACE FUNCTION public.giftora_master_admin_set_business_status(
  p_business_id uuid,
  p_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_business_name text;
  v_old_status text;
BEGIN
  IF NOT public.is_giftora_master_admin() THEN
    RAISE EXCEPTION 'Master Admin access required';
  END IF;

  IF p_status NOT IN ('active', 'suspended') THEN
    RAISE EXCEPTION 'Invalid business status';
  END IF;

  SELECT business_name, COALESCE(account_status, 'active')
    INTO v_business_name, v_old_status
    FROM public.businesses
   WHERE id = p_business_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found';
  END IF;

  IF v_old_status = p_status THEN
    RETURN;
  END IF;

  UPDATE public.businesses
     SET account_status = p_status
   WHERE id = p_business_id;

  INSERT INTO public.giftora_admin_activity
    (admin_id, action, target_type, target_id, details)
  VALUES
    (auth.uid(),
     CASE WHEN p_status = 'suspended' THEN 'Business suspended' ELSE 'Business reactivated' END,
     'business',
     p_business_id,
     v_business_name || ' | ' || v_old_status || ' -> ' || p_status);
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_master_admin_set_business_status(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_master_admin_set_business_status(uuid, text) TO authenticated;
