-- GIFTORA 035: remove the legacy visit policy that still granted Master Admin row access.
-- The owner-only policy created in migration 034 remains in place.
DROP POLICY IF EXISTS "Owners manage their visits" ON public.visits;
