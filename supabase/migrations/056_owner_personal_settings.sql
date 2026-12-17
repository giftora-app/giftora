-- GIFTORA: owner-editable personal contact details for each business account.
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS owner_name text,
  ADD COLUMN IF NOT EXISTS owner_phone text;

COMMENT ON COLUMN public.businesses.owner_name IS 'Business owner personal name; editable by the business owner.';
COMMENT ON COLUMN public.businesses.owner_phone IS 'Business owner personal contact number; editable by the business owner.';
