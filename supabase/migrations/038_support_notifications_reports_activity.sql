-- GIFTORA 038: safe foundations for Support, Notifications, Reports and Activity Log.
-- No direct table access is granted. All reads/writes go through role-checking RPCs.

CREATE TABLE IF NOT EXISTS public.giftora_support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL,
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 4 AND 120),
  message text NOT NULL CHECK (char_length(message) BETWEEN 10 AND 3000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
  admin_reply text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.giftora_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 100),
  message text NOT NULL CHECK (char_length(message) BETWEEN 3 AND 2000),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.giftora_admin_activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id uuid NOT NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  details text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.giftora_support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.giftora_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.giftora_admin_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.giftora_support_tickets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.giftora_notifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.giftora_admin_activity FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.giftora_owner_create_support_ticket(
  p_business_id uuid, p_subject text, p_message text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_ticket_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id=p_business_id AND b.owner_id=auth.uid()
  ) THEN RAISE EXCEPTION 'Business owner access required'; END IF;
  IF char_length(trim(coalesce(p_subject,''))) NOT BETWEEN 4 AND 120
     OR char_length(trim(coalesce(p_message,''))) NOT BETWEEN 10 AND 3000 THEN
    RAISE EXCEPTION 'Please enter a valid subject and message';
  END IF;
  INSERT INTO public.giftora_support_tickets(business_id,owner_id,subject,message)
  VALUES(p_business_id,auth.uid(),trim(p_subject),trim(p_message))
  RETURNING id INTO v_ticket_id;
  RETURN v_ticket_id;
END; $$;

CREATE OR REPLACE FUNCTION public.giftora_master_admin_support_tickets()
RETURNS TABLE(ticket_id uuid,business_name text,subject text,message text,status text,admin_reply text,created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.is_giftora_master_admin() THEN RAISE EXCEPTION 'Master Admin access required'; END IF;
  RETURN QUERY
  SELECT t.id,b.business_name,t.subject,t.message,t.status,t.admin_reply,t.created_at
  FROM public.giftora_support_tickets t
  JOIN public.businesses b ON b.id=t.business_id
  ORDER BY CASE WHEN t.status='open' THEN 0 WHEN t.status='in_progress' THEN 1 ELSE 2 END,t.created_at DESC
  LIMIT 200;
END; $$;

CREATE OR REPLACE FUNCTION public.giftora_master_admin_update_support_ticket(
  p_ticket_id uuid,p_status text,p_admin_reply text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.is_giftora_master_admin() THEN RAISE EXCEPTION 'Master Admin access required'; END IF;
  IF p_status NOT IN ('open','in_progress','resolved','closed') THEN RAISE EXCEPTION 'Invalid ticket status'; END IF;
  UPDATE public.giftora_support_tickets
  SET status=p_status,admin_reply=NULLIF(trim(coalesce(p_admin_reply,'')),''),updated_at=now()
  WHERE id=p_ticket_id;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.giftora_admin_activity(admin_id,action,target_type,target_id,details)
  VALUES(auth.uid(),'support_ticket_updated','support_ticket',p_ticket_id::text,'Status: '||p_status);
  RETURN true;
END; $$;

CREATE OR REPLACE FUNCTION public.giftora_master_admin_broadcast_notification(
  p_title text,p_message text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_count integer;
BEGIN
  IF NOT public.is_giftora_master_admin() THEN RAISE EXCEPTION 'Master Admin access required'; END IF;
  IF char_length(trim(coalesce(p_title,''))) NOT BETWEEN 3 AND 100
     OR char_length(trim(coalesce(p_message,''))) NOT BETWEEN 3 AND 2000 THEN
    RAISE EXCEPTION 'Please enter a valid notification title and message';
  END IF;
  INSERT INTO public.giftora_notifications(user_id,title,message,created_by)
  SELECT DISTINCT b.owner_id,trim(p_title),trim(p_message),auth.uid()
  FROM public.businesses b WHERE b.owner_id IS NOT NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  INSERT INTO public.giftora_admin_activity(admin_id,action,target_type,details)
  VALUES(auth.uid(),'notification_broadcast','owners',v_count::text||' owner notifications created');
  RETURN v_count;
END; $$;

CREATE OR REPLACE FUNCTION public.giftora_owner_notifications()
RETURNS TABLE(notification_id uuid,title text,message text,created_at timestamptz,read_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  RETURN QUERY SELECT n.id,n.title,n.message,n.created_at,n.read_at
  FROM public.giftora_notifications n
  WHERE n.user_id=auth.uid()
  ORDER BY n.created_at DESC LIMIT 100;
END; $$;

CREATE OR REPLACE FUNCTION public.giftora_owner_mark_notification_read(p_notification_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  UPDATE public.giftora_notifications SET read_at=now()
  WHERE id=p_notification_id AND user_id=auth.uid();
  RETURN FOUND;
END; $$;

CREATE OR REPLACE FUNCTION public.giftora_master_admin_activity()
RETURNS TABLE(action text,target_type text,target_id text,details text,created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.is_giftora_master_admin() THEN RAISE EXCEPTION 'Master Admin access required'; END IF;
  RETURN QUERY SELECT a.action,a.target_type,a.target_id,a.details,a.created_at
  FROM public.giftora_admin_activity a ORDER BY a.created_at DESC LIMIT 200;
END; $$;

CREATE OR REPLACE FUNCTION public.giftora_master_admin_report_totals()
RETURNS TABLE(total_businesses bigint,active_businesses bigint,suspended_businesses bigint,total_owners bigint,total_customers bigint,total_visits bigint,total_rewards bigint,total_redemptions bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.is_giftora_master_admin() THEN RAISE EXCEPTION 'Master Admin access required'; END IF;
  RETURN QUERY SELECT
    (SELECT count(*) FROM public.businesses),
    (SELECT count(*) FROM public.businesses WHERE coalesce(account_status,'active')='active'),
    (SELECT count(*) FROM public.businesses WHERE coalesce(account_status,'active')<>'active'),
    (SELECT count(DISTINCT owner_id) FROM public.businesses WHERE owner_id IS NOT NULL),
    (SELECT count(*) FROM public.customers),
    (SELECT count(*) FROM public.visits),
    (SELECT count(*) FROM public.rewards),
    (SELECT count(*) FROM public.reward_redemptions);
END; $$;

DO $$
DECLARE f regprocedure;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.giftora_owner_create_support_ticket(uuid,text,text)'::regprocedure,
    'public.giftora_master_admin_support_tickets()'::regprocedure,
    'public.giftora_master_admin_update_support_ticket(uuid,text,text)'::regprocedure,
    'public.giftora_master_admin_broadcast_notification(text,text)'::regprocedure,
    'public.giftora_owner_notifications()'::regprocedure,
    'public.giftora_owner_mark_notification_read(uuid)'::regprocedure,
    'public.giftora_master_admin_activity()'::regprocedure,
    'public.giftora_master_admin_report_totals()'::regprocedure
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated',f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f);
  END LOOP;
END $$;
