-- GIFTORA 040: owner-only support ticket history
CREATE OR REPLACE FUNCTION public.giftora_owner_support_tickets(p_business_id uuid)
RETURNS TABLE(
  ticket_id uuid,
  subject text,
  message text,
  status text,
  admin_reply text,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = p_business_id AND b.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Business owner access required';
  END IF;

  RETURN QUERY
  SELECT t.id, t.subject, t.message, t.status, t.admin_reply, t.created_at, t.updated_at
  FROM public.giftora_support_tickets t
  WHERE t.business_id = p_business_id
    AND t.owner_id = auth.uid()
  ORDER BY t.created_at DESC
  LIMIT 100;
END;
$$;

REVOKE ALL ON FUNCTION public.giftora_owner_support_tickets(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_owner_support_tickets(uuid) TO authenticated;
