-- Sync-Speicher für die local-first App: ein Datensatz pro lokaler Zeile (Tabelle + ID).
-- Jeder Nutzer sieht und ändert ausschliesslich seine eigenen Daten (RLS).
create table public.sync_records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tbl text not null check (char_length(tbl) between 1 and 64),
  id text not null check (char_length(id) between 1 and 200),
  data jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, tbl, id)
);

create index sync_records_user_updated on public.sync_records (user_id, updated_at);

-- Serverzeit als Sync-Cursor (Client-Uhren werden nicht vertraut).
create function public.sync_records_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger sync_records_touch before insert or update on public.sync_records
for each row execute function public.sync_records_touch();

alter table public.sync_records enable row level security;

create policy "eigene Daten lesen" on public.sync_records
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "eigene Daten anlegen" on public.sync_records
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "eigene Daten ändern" on public.sync_records
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "eigene Daten löschen" on public.sync_records
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.sync_records from anon;

-- Privater Speicher für Bilder (Geräte- und Fortschrittsfotos), Pfad {user_id}/{tabelle}/{id}.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('user-files', 'user-files', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

create policy "eigene Dateien lesen" on storage.objects
  for select to authenticated using (bucket_id = 'user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "eigene Dateien anlegen" on storage.objects
  for insert to authenticated with check (bucket_id = 'user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "eigene Dateien ändern" on storage.objects
  for update to authenticated using (bucket_id = 'user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "eigene Dateien löschen" on storage.objects
  for delete to authenticated using (bucket_id = 'user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
