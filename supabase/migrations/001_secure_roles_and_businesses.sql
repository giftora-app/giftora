-- GIFTORA: secure foundation for account roles and business ownership
-- Run this in Supabase SQL Editor on the GIFTORA-MUMBAI project.

CREATE OR REPLACE FUNCTION public.is_giftora_master_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'master_admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_giftora_master_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_giftora_master_admin() TO authenticated;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read their own role" ON public.user_roles;
CREATE POLICY "Users can read their own role"
ON public.user_roles
FOR SELECT
TO authenticated
USING (user_id = auth.uid() OR public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Owners and admins can read businesses" ON public.businesses;
CREATE POLICY "Owners and admins can read businesses"
ON public.businesses
FOR SELECT
TO authenticated
USING (owner_id = auth.uid() OR public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Owners can create their own business" ON public.businesses;
CREATE POLICY "Owners can create their own business"
ON public.businesses
FOR INSERT
TO authenticated
WITH CHECK (owner_id = auth.uid() OR public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Owners and admins can update businesses" ON public.businesses;
CREATE POLICY "Owners and admins can update businesses"
ON public.businesses
FOR UPDATE
TO authenticated
USING (owner_id = auth.uid() OR public.is_giftora_master_admin())
WITH CHECK (owner_id = auth.uid() OR public.is_giftora_master_admin());

DROP POLICY IF EXISTS "Only admins can delete businesses" ON public.businesses;
CREATE POLICY "Only admins can delete businesses"
ON public.businesses
FOR DELETE
TO authenticated
USING (public.is_giftora_master_admin());
