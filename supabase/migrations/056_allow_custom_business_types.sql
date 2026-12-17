-- Allow any owner-entered business type; known types are guided by the app UI.
ALTER TABLE public.businesses
  DROP CONSTRAINT IF EXISTS businesses_business_type_check;

ALTER TABLE public.businesses
  ALTER COLUMN business_type SET DEFAULT 'other';
