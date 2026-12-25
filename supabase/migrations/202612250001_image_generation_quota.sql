create table if not exists public.jarvis_image_quota (
  user_id uuid primary key references auth.users(id) on delete cascade,
  max_images integer not null default 3 check (max_images between 0 and 10000),
  used_images integer not null default 0 check (used_images >= 0),
  updated_at timestamptz not null default now(),
  check (used_images <= max_images)
);

create table if not exists public.jarvis_image_generation_reservations (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('reserved', 'completed', 'released', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes'
);
create index if not exists jarvis_image_reservations_active_idx
  on public.jarvis_image_generation_reservations(user_id, expires_at)
  where status = 'reserved';

alter table public.jarvis_image_quota enable row level security;
alter table public.jarvis_image_generation_reservations enable row level security;
revoke all on public.jarvis_image_quota from anon, authenticated;
revoke all on public.jarvis_image_generation_reservations from anon, authenticated;

create or replace function public.jarvis_image_quota_status()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_max integer;
  v_used integer;
  v_reserved integer;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  insert into public.jarvis_image_quota(user_id) values (v_user) on conflict (user_id) do nothing;
  select q.max_images, q.used_images into v_max, v_used
    from public.jarvis_image_quota q where q.user_id = v_user;
  select count(*)::integer into v_reserved
    from public.jarvis_image_generation_reservations r
    where r.user_id = v_user and r.status = 'reserved' and r.expires_at > now();
  return jsonb_build_object('limit', v_max, 'used', v_used, 'remaining', greatest(0, v_max - v_used - v_reserved));
end;
$$;

create or replace function public.jarvis_reserve_image_generation(p_reservation_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_max integer;
  v_used integer;
  v_reserved integer;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  insert into public.jarvis_image_quota(user_id) values (v_user) on conflict (user_id) do nothing;
  select q.max_images, q.used_images into v_max, v_used
    from public.jarvis_image_quota q where q.user_id = v_user for update;
  update public.jarvis_image_generation_reservations
    set status = 'expired'
    where user_id = v_user and status = 'reserved' and expires_at <= now();
  select count(*)::integer into v_reserved
    from public.jarvis_image_generation_reservations r
    where r.user_id = v_user and r.status = 'reserved' and r.expires_at > now();
  if v_used + v_reserved >= v_max then
    return jsonb_build_object('allowed', false, 'limit', v_max, 'used', v_used, 'remaining', 0);
  end if;
  insert into public.jarvis_image_generation_reservations(id, user_id, status)
    values (p_reservation_id, v_user, 'reserved');
  return jsonb_build_object('allowed', true, 'reservation_id', p_reservation_id, 'limit', v_max,
    'used', v_used, 'remaining', greatest(0, v_max - v_used - v_reserved - 1));
end;
$$;

create or replace function public.jarvis_complete_image_generation(p_reservation_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_max integer;
  v_used integer;
  v_changed integer;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select q.max_images, q.used_images into v_max, v_used
    from public.jarvis_image_quota q where q.user_id = v_user for update;
  if not found then raise exception 'No quota reservation exists'; end if;
  update public.jarvis_image_generation_reservations
    set status = 'completed'
    where id = p_reservation_id and user_id = v_user and status = 'reserved' and expires_at > now();
  get diagnostics v_changed = row_count;
  if v_changed = 1 then
    update public.jarvis_image_quota set used_images = used_images + 1, updated_at = now()
      where user_id = v_user and used_images < max_images returning max_images, used_images into v_max, v_used;
    if not found then raise exception 'Image quota is exhausted'; end if;
  else
    select q.max_images, q.used_images into v_max, v_used from public.jarvis_image_quota q where q.user_id = v_user;
  end if;
  return jsonb_build_object('limit', v_max, 'used', v_used, 'remaining', greatest(0, v_max - v_used));
end;
$$;

create or replace function public.jarvis_release_image_generation(p_reservation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  update public.jarvis_image_generation_reservations set status = 'released'
    where id = p_reservation_id and user_id = v_user and status = 'reserved';
end;
$$;

create or replace function public.jarvis_admin_set_image_limit(p_user_id uuid, p_max_images integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean, false) is not true then
    raise exception 'Administrator access required';
  end if;
  if p_max_images < 0 or p_max_images > 10000 then raise exception 'Invalid image limit'; end if;
  insert into public.jarvis_image_quota(user_id, max_images) values (p_user_id, p_max_images)
    on conflict (user_id) do update set max_images = excluded.max_images, updated_at = now();
end;
$$;

revoke all on function public.jarvis_image_quota_status() from public, anon;
revoke all on function public.jarvis_reserve_image_generation(uuid) from public, anon;
revoke all on function public.jarvis_complete_image_generation(uuid) from public, anon;
revoke all on function public.jarvis_release_image_generation(uuid) from public, anon;
revoke all on function public.jarvis_admin_set_image_limit(uuid, integer) from public, anon;
grant execute on function public.jarvis_image_quota_status() to authenticated;
grant execute on function public.jarvis_reserve_image_generation(uuid) to authenticated;
grant execute on function public.jarvis_complete_image_generation(uuid) to authenticated;
grant execute on function public.jarvis_release_image_generation(uuid) to authenticated;
grant execute on function public.jarvis_admin_set_image_limit(uuid, integer) to authenticated;
