insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-logos', 'business-logos', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/png','image/jpeg','image/webp'];

drop policy if exists "Public can view business logos" on storage.objects;
create policy "Public can view business logos"
on storage.objects for select
using (bucket_id = 'business-logos');

drop policy if exists "Owners upload their business logos" on storage.objects;
create policy "Owners upload their business logos"
on storage.objects for insert to authenticated
with check (bucket_id = 'business-logos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Owners update their business logos" on storage.objects;
create policy "Owners update their business logos"
on storage.objects for update to authenticated
using (bucket_id = 'business-logos' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'business-logos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Owners delete their business logos" on storage.objects;
create policy "Owners delete their business logos"
on storage.objects for delete to authenticated
using (bucket_id = 'business-logos' and (storage.foldername(name))[1] = auth.uid()::text);
