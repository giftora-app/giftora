-- GIFTORA 050: optional per-reward photo settings and secure owner uploads.
BEGIN;
ALTER TABLE public.rewards
  ADD COLUMN IF NOT EXISTS photo_mode text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS photo_url text;
ALTER TABLE public.rewards DROP CONSTRAINT IF EXISTS rewards_photo_mode_check;
ALTER TABLE public.rewards ADD CONSTRAINT rewards_photo_mode_check CHECK (photo_mode IN ('none','upload','giftora'));
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('reward-photos','reward-photos',true,5242880,ARRAY['image/png','image/jpeg','image/webp'])
ON CONFLICT (id) DO UPDATE SET public=true,file_size_limit=5242880,allowed_mime_types=ARRAY['image/png','image/jpeg','image/webp'];
DROP POLICY IF EXISTS "Public can view reward photos" ON storage.objects;
CREATE POLICY "Public can view reward photos" ON storage.objects FOR SELECT USING (bucket_id='reward-photos');
DROP POLICY IF EXISTS "Owners upload reward photos" ON storage.objects;
CREATE POLICY "Owners upload reward photos" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id='reward-photos' AND (storage.foldername(name))[1]=auth.uid()::text);
DROP POLICY IF EXISTS "Owners update reward photos" ON storage.objects;
CREATE POLICY "Owners update reward photos" ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id='reward-photos' AND (storage.foldername(name))[1]=auth.uid()::text)
WITH CHECK (bucket_id='reward-photos' AND (storage.foldername(name))[1]=auth.uid()::text);
DROP POLICY IF EXISTS "Owners delete reward photos" ON storage.objects;
CREATE POLICY "Owners delete reward photos" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id='reward-photos' AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE OR REPLACE FUNCTION public.giftora_customer_pin_login(
  p_business_id uuid,
  p_phone text,
  p_pin text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  digits text;
  c public.customers%ROWTYPE;
  cred public.customer_pin_credentials%ROWTYPE;
  attempts public.customer_pin_login_attempts%ROWTYPE;
  result jsonb;
BEGIN
  digits := regexp_replace(COALESCE(p_phone,''),'[^0-9]','','g');
  IF char_length(digits) NOT BETWEEN 10 AND 15
     OR COALESCE(p_pin,'') !~ '^[0-9]{4}$' THEN
    RETURN jsonb_build_object('error','Mobile number ya 4-digit PIN check karein');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.businesses
    WHERE id=p_business_id AND COALESCE(account_status,'active')='active'
  ) THEN
    RAISE EXCEPTION 'Business nahi mila';
  END IF;

  INSERT INTO public.customer_pin_login_attempts(business_id,phone_digits)
  VALUES(p_business_id,digits)
  ON CONFLICT (business_id,phone_digits) DO NOTHING;

  SELECT * INTO attempts
  FROM public.customer_pin_login_attempts
  WHERE business_id=p_business_id AND phone_digits=digits
  FOR UPDATE;

  IF attempts.locked_until IS NOT NULL AND attempts.locked_until>now() THEN
    RETURN jsonb_build_object('error','Bahut attempts ho gaye. 15 minute baad try karein.');
  END IF;

  SELECT * INTO c
  FROM public.customers
  WHERE business_id=p_business_id
    AND regexp_replace(COALESCE(phone,''),'[^0-9]','','g')=digits
  ORDER BY created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    UPDATE public.customer_pin_login_attempts
    SET failed_attempts=failed_attempts+1,
        locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE NULL END,
        updated_at=now()
    WHERE business_id=p_business_id AND phone_digits=digits;
    RETURN jsonb_build_object('error','Mobile number ya PIN sahi nahi hai');
  END IF;

  SELECT * INTO cred
  FROM public.customer_pin_credentials
  WHERE customer_id=c.id;

  IF NOT FOUND
     OR (cred.locked_until IS NOT NULL AND cred.locked_until>now())
     OR extensions.crypt(p_pin,cred.pin_hash)<>cred.pin_hash THEN
    UPDATE public.customer_pin_login_attempts
    SET failed_attempts=failed_attempts+1,
        locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE NULL END,
        updated_at=now()
    WHERE business_id=p_business_id AND phone_digits=digits;

    IF FOUND AND cred.customer_id IS NOT NULL THEN
      UPDATE public.customer_pin_credentials
      SET failed_attempts=failed_attempts+1,
          locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE NULL END,
          updated_at=now()
      WHERE customer_id=c.id;
    END IF;

    RETURN jsonb_build_object('error','Mobile number ya PIN sahi nahi hai');
  END IF;

  UPDATE public.customer_pin_credentials
  SET failed_attempts=0,locked_until=NULL,updated_at=now()
  WHERE customer_id=c.id;

  UPDATE public.customer_pin_login_attempts
  SET failed_attempts=0,locked_until=NULL,updated_at=now()
  WHERE business_id=p_business_id AND phone_digits=digits;

  SELECT jsonb_build_object(
    'phone',c.phone,
    'business',jsonb_build_object(
      'business_id',c.business_id,
      'business_name',b.business_name,
      'logo_url',b.logo_url,
      'total_visits',(SELECT count(*) FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id),
      'last_visit',(SELECT max(v.visit_date) FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id),
      'visit_history',COALESCE((
        SELECT jsonb_agg(h.visit_date ORDER BY h.visit_date DESC)
        FROM (
          SELECT v.visit_date
          FROM public.visits v
          WHERE v.customer_id=c.id
            AND v.business_id=c.business_id
          ORDER BY v.visit_date DESC
          LIMIT LEAST(20, GREATEST(
            (SELECT count(*) FROM public.visits allv
             WHERE allv.customer_id=c.id AND allv.business_id=c.business_id)
            - COALESCE((
              SELECT j.visits_at_start
              FROM public.customer_reward_journeys j
              WHERE j.business_id=c.business_id AND j.customer_id=c.id
            ),0),
            0
          ))
        ) h
      ),'[]'::jsonb),
      'rewards',COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id',r.id,
          'reward_name',r.reward_name,
          'description',r.description,
          'photo_mode',r.photo_mode,
          'photo_url',r.photo_url,
          'visits_required',r.visits_required,
          'progress',LEAST(GREATEST(
            (SELECT count(*) FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id)
            - COALESCE((SELECT rr.visits_at_redemption FROM public.reward_redemptions rr
              WHERE rr.customer_id=c.id AND rr.reward_id=r.id AND rr.business_id=c.business_id
              ORDER BY rr.redeemed_at DESC LIMIT 1),0),0),r.visits_required),
          'eligible',(SELECT count(*) FROM public.visits v WHERE v.customer_id=c.id AND v.business_id=c.business_id)
            - COALESCE((SELECT rr.visits_at_redemption FROM public.reward_redemptions rr
              WHERE rr.customer_id=c.id AND rr.reward_id=r.id AND rr.business_id=c.business_id
              ORDER BY rr.redeemed_at DESC LIMIT 1),0)>=r.visits_required,
          'redeemed_count',(SELECT count(*) FROM public.reward_redemptions rr
            WHERE rr.customer_id=c.id AND rr.reward_id=r.id AND rr.business_id=c.business_id),
          'unlocked_at',(SELECT u.unlocked_at FROM public.customer_reward_unlocks u
            WHERE u.customer_id=c.id AND u.reward_id=r.id AND u.business_id=c.business_id
              AND u.redeemed_at IS NULL AND u.expires_at>now()
            ORDER BY u.unlocked_at DESC LIMIT 1),
          'expires_at',(SELECT u.expires_at FROM public.customer_reward_unlocks u
            WHERE u.customer_id=c.id AND u.reward_id=r.id AND u.business_id=c.business_id
              AND u.redeemed_at IS NULL AND u.expires_at>now()
            ORDER BY u.unlocked_at DESC LIMIT 1),
          'expired',COALESCE((SELECT (u.redeemed_at IS NULL AND u.expires_at<=now())
            FROM public.customer_reward_unlocks u
            WHERE u.customer_id=c.id AND u.reward_id=r.id AND u.business_id=c.business_id
            ORDER BY u.unlocked_at DESC LIMIT 1),false)
        ))
        FROM public.rewards r
        WHERE r.business_id=c.business_id AND r.active=true
      ),'[]'::jsonb)
    )
  ) INTO result
  FROM public.businesses b
  WHERE b.id=c.business_id;

  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.giftora_customer_pin_login(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_customer_pin_login(uuid,text,text) TO anon,authenticated;
COMMIT;
