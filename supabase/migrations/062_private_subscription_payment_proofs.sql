-- GIFTORA 062: private storage for subscription payment proofs.
BEGIN;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('subscription-payment-proofs', 'subscription-payment-proofs', false, 3145728, ARRAY['image/png','image/jpeg','image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 3145728, allowed_mime_types = ARRAY['image/png','image/jpeg','image/webp'];

DROP POLICY IF EXISTS "Owners upload own subscription payment proofs" ON storage.objects;
CREATE POLICY "Owners upload own subscription payment proofs" ON storage.objects
FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'subscription-payment-proofs'
  AND EXISTS (SELECT 1 FROM public.businesses b WHERE b.id::text = (storage.foldername(name))[1] AND b.owner_id = auth.uid())
);
DROP POLICY IF EXISTS "Owners and admins read subscription payment proofs" ON storage.objects;
CREATE POLICY "Owners and admins read subscription payment proofs" ON storage.objects
FOR SELECT TO authenticated USING (
  bucket_id = 'subscription-payment-proofs'
  AND (public.is_giftora_master_admin() OR EXISTS (
    SELECT 1 FROM public.businesses b WHERE b.id::text = (storage.foldername(name))[1] AND b.owner_id = auth.uid()
  ))
);
DROP POLICY IF EXISTS "Owners delete own subscription payment proofs" ON storage.objects;
CREATE POLICY "Owners delete own subscription payment proofs" ON storage.objects
FOR DELETE TO authenticated USING (
  bucket_id = 'subscription-payment-proofs'
  AND EXISTS (SELECT 1 FROM public.businesses b WHERE b.id::text = (storage.foldername(name))[1] AND b.owner_id = auth.uid())
);
COMMIT;
