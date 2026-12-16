-- GIFTORA 035: remove the legacy broad Master Admin visits policy.
-- Migration 034 replaced the owner-only policy under a new name; this drops
-- the older permissive policy so it cannot grant Master Admin direct row access.

DROP POLICY IF EXISTS "Owners manage their visits" ON public.visits;
