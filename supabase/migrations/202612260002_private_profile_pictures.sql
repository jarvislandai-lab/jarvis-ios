-- Optional per-account 192px JPEG. Deliberately excluded from auth metadata
-- so that it does not inflate every access token or require a public bucket.
create table if not exists public.jarvis_profile_pictures (
  user_id uuid primary key references auth.users(id) on delete cascade,
  picture text not null check (
    octet_length(picture) between 28 and 150000
    and picture ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+={0,2}$'
  )
);
alter table public.jarvis_profile_pictures enable row level security;
alter table public.jarvis_profile_pictures force row level security;
revoke all on public.jarvis_profile_pictures from public, anon;
grant select, insert, update, delete on public.jarvis_profile_pictures to authenticated;
drop policy if exists own_picture on public.jarvis_profile_pictures;
create policy own_picture on public.jarvis_profile_pictures for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
