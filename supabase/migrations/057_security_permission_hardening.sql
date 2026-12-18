-- GIFTORA 057: tighten direct QR-request and non-operational table permissions.
-- Database permissions only. No application data, UI, reward logic, owner approval,
-- customer history, or QR request flow is changed.

BEGIN;

-- Customer QR requests already go through /api/visit-request, which uses the
-- server-side service-role client and applies the per-IP limit before this RPC.
-- Keep that route working while preventing clients from bypassing the rate limit.
REVOKE ALL ON FUNCTION public.giftora_request_visit(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_request_visit(uuid, text, text)
  TO service_role;

-- Remove non-operational table privileges only. Existing authenticated CRUD
-- privileges and business-scoped RLS policies remain unchanged.
REVOKE REFERENCES, TRIGGER, TRUNCATE
  ON TABLE public.business_offers
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
