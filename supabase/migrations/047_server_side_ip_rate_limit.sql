-- GIFTORA 047: server-side per-IP rate limiting for public QR visit requests.
-- IP addresses are HMAC-hashed by the server; raw IPs are never stored.
-- Limit: 30 requests per business per IP in a rolling fixed 10-minute window.

CREATE TABLE IF NOT EXISTS public.giftora_visit_ip_limits (
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  ip_hash text NOT NULL CHECK (ip_hash ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, ip_hash)
);

ALTER TABLE public.giftora_visit_ip_limits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.giftora_visit_ip_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.giftora_visit_ip_limits TO service_role;

CREATE OR REPLACE FUNCTION public.giftora_check_visit_ip_limit(
  p_business_id uuid,
  p_ip_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF p_business_id IS NULL
     OR COALESCE(p_ip_hash,'') !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid rate limit key';
  END IF;

  INSERT INTO public.giftora_visit_ip_limits(
    business_id, ip_hash, window_started_at, request_count, updated_at
  )
  VALUES (p_business_id, p_ip_hash, now(), 1, now())
  ON CONFLICT (business_id, ip_hash) DO UPDATE
  SET window_started_at = CASE
        WHEN public.giftora_visit_ip_limits.window_started_at <= now() - interval '10 minutes'
          THEN now()
        ELSE public.giftora_visit_ip_limits.window_started_at
      END,
      request_count = CASE
        WHEN public.giftora_visit_ip_limits.window_started_at <= now() - interval '10 minutes'
          THEN 1
        ELSE public.giftora_visit_ip_limits.request_count + 1
      END,
      updated_at = now()
  RETURNING request_count INTO v_count;

  RETURN v_count <= 30;
END;
$function$;

REVOKE ALL ON FUNCTION public.giftora_check_visit_ip_limit(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_check_visit_ip_limit(uuid,text) TO service_role;

-- All QR requests must pass through the server route so clients cannot bypass IP checks.
REVOKE ALL ON FUNCTION public.giftora_request_visit(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_request_visit(uuid,text,text) TO service_role;
