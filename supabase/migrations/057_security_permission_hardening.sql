-- GIFTORA 057: enforce server-only QR visit RPC and remove unnecessary trigger-function grants.
-- This migration changes database permissions only. It does not alter application data,
-- reward logic, QR request logic, owner approval, or customer history.

BEGIN;

-- Public QR requests must pass through /api/visit-request so the server-side
-- per-IP rate limit in migration 047 cannot be bypassed by direct client RPC calls.
REVOKE ALL ON FUNCTION public.giftora_request_visit(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.giftora_request_visit(uuid, text, text)
  TO service_role;

-- These functions are invoked by PostgreSQL triggers, not directly by API clients.
-- Remove unnecessary direct execution privileges while preserving the triggers.
REVOKE ALL ON FUNCTION public.giftora_sync_journey_after_redemption()
  FROM PUBLIC, anon, authenticated, service_role;

-- Event-trigger function: only PostgreSQL event-trigger machinery should invoke it.
REVOKE ALL ON FUNCTION public.rls_auto_enable()
  FROM PUBLIC, anon, authenticated, service_role;

-- Remove non-operational table privileges. Keep authenticated owner CRUD privileges
-- governed by the existing business-scoped RLS policies.
REVOKE REFERENCES, TRIGGER, TRUNCATE
  ON TABLE public.business_offers
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
