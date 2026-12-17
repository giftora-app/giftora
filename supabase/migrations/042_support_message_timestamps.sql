-- GIFTORA 042: precise timestamps for each support conversation message
ALTER TABLE public.giftora_support_tickets
  ADD COLUMN IF NOT EXISTS admin_reply_at timestamptz,
  ADD COLUMN IF NOT EXISTS owner_reply_at timestamptz;

-- Backfill the latest known reply time without pretending to know separate historical times.
UPDATE public.giftora_support_tickets
SET admin_reply_at = updated_at
WHERE admin_reply IS NOT NULL AND admin_reply_at IS NULL;

UPDATE public.giftora_support_tickets
SET owner_reply_at = updated_at
WHERE owner_reply IS NOT NULL AND owner_reply_at IS NULL;

CREATE OR REPLACE FUNCTION public.giftora_master_admin_update_support_ticket(
  p_ticket_id uuid,p_status text,p_admin_reply text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_reply text := NULLIF(trim(coalesce(p_admin_reply,'')),'');
BEGIN
  IF NOT public.is_giftora_master_admin() THEN RAISE EXCEPTION 'Master Admin access required'; END IF;
  IF p_status NOT IN ('open','in_progress','resolved','closed') THEN RAISE EXCEPTION 'Invalid ticket status'; END IF;
  UPDATE public.giftora_support_tickets
  SET status=p_status,
      admin_reply=COALESCE(v_reply,admin_reply),
      admin_reply_at=CASE WHEN v_reply IS NOT NULL THEN now() ELSE admin_reply_at END,
      updated_at=now()
  WHERE id=p_ticket_id;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.giftora_admin_activity(admin_id,action,target_type,target_id,details)
  VALUES(auth.uid(),'support_ticket_updated','support_ticket',p_ticket_id::text,'Status: '||p_status);
  RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.giftora_master_admin_update_support_ticket(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_master_admin_update_support_ticket(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.giftora_owner_reply_support_ticket(p_ticket_id uuid, p_reply text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.uid() IS NULL OR char_length(trim(coalesce(p_reply,''))) NOT BETWEEN 2 AND 2000 THEN
    RAISE EXCEPTION 'Please enter a valid reply';
  END IF;
  UPDATE public.giftora_support_tickets t
     SET owner_reply=trim(p_reply), owner_reply_at=now(), updated_at=now()
    FROM public.businesses b
   WHERE t.id=p_ticket_id AND b.id=t.business_id
     AND b.owner_id=auth.uid() AND t.owner_id=auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Support ticket not found or access denied'; END IF;
  RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.giftora_owner_reply_support_ticket(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_owner_reply_support_ticket(uuid,text) TO authenticated;

DROP FUNCTION IF EXISTS public.giftora_master_admin_support_tickets();
CREATE FUNCTION public.giftora_master_admin_support_tickets()
RETURNS TABLE(ticket_id uuid,business_name text,subject text,message text,status text,admin_reply text,owner_reply text,created_at timestamptz,admin_reply_at timestamptz,owner_reply_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.is_giftora_master_admin() THEN RAISE EXCEPTION 'Master Admin access required'; END IF;
  RETURN QUERY
  SELECT t.id,b.business_name,t.subject,t.message,t.status,t.admin_reply,t.owner_reply,t.created_at,t.admin_reply_at,t.owner_reply_at
  FROM public.giftora_support_tickets t JOIN public.businesses b ON b.id=t.business_id
  ORDER BY CASE WHEN t.status='open' THEN 0 WHEN t.status='in_progress' THEN 1 ELSE 2 END,t.created_at DESC
  LIMIT 200;
END; $$;
REVOKE ALL ON FUNCTION public.giftora_master_admin_support_tickets() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_master_admin_support_tickets() TO authenticated;

DROP FUNCTION IF EXISTS public.giftora_owner_support_tickets(uuid);
CREATE FUNCTION public.giftora_owner_support_tickets(p_business_id uuid)
RETURNS TABLE(ticket_id uuid,subject text,message text,status text,admin_reply text,owner_reply text,created_at timestamptz,updated_at timestamptz,admin_reply_at timestamptz,owner_reply_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.businesses b WHERE b.id=p_business_id AND b.owner_id=auth.uid()) THEN
    RAISE EXCEPTION 'Business owner access required';
  END IF;
  RETURN QUERY
  SELECT t.id,t.subject,t.message,t.status,t.admin_reply,t.owner_reply,t.created_at,t.updated_at,t.admin_reply_at,t.owner_reply_at
  FROM public.giftora_support_tickets t
  WHERE t.business_id=p_business_id AND t.owner_id=auth.uid()
  ORDER BY t.created_at DESC LIMIT 100;
END; $$;
REVOKE ALL ON FUNCTION public.giftora_owner_support_tickets(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_owner_support_tickets(uuid) TO authenticated;
