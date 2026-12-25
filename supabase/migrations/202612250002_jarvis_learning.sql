create table if not exists public.jarvis_learning_events (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  skill text not null check (skill in ('video','image','research','coding','business','personal','computer-control','language','security')),
  success boolean not null,
  duration_ms bigint check (duration_ms is null or duration_ms >= 0),
  feedback text check (feedback is null or feedback in ('correction','try_another_method','better_previous','positive')),
  strategy_id text not null check (strategy_id in ('baseline','verify_result','ask_missing_details','concise_steps','preserve_context','grayscale','sepia','cinematic','brightness','contrast','saturation','blur','sharpen','vignette','trim','speed','merge')),
  created_at timestamptz not null
);
create index if not exists jarvis_learning_events_user_created on public.jarvis_learning_events(user_id, created_at desc);
alter table public.jarvis_learning_events enable row level security;
revoke all on public.jarvis_learning_events from anon, authenticated;
alter table public.jarvis_learning_events drop constraint if exists jarvis_learning_events_strategy_id_check;
alter table public.jarvis_learning_events add constraint jarvis_learning_events_strategy_id_check
  check (strategy_id in ('baseline','verify_result','ask_missing_details','concise_steps','preserve_context','grayscale','sepia','cinematic','brightness','contrast','saturation','blur','sharpen','vignette','trim','speed','merge'));

create table if not exists public.jarvis_learning_strategies (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  skill text not null check (skill in ('video','image','research','coding','business','personal','computer-control','language','security')),
  version integer not null check (version > 0),
  strategy_id text not null check (strategy_id in ('verify_result','ask_missing_details','compare_alternatives','concise_steps','preserve_context')),
  state text not null check (state in ('proposed','active','rolled_back')),
  source text not null check (source in ('feedback','manual')),
  created_at timestamptz not null,
  unique(user_id, skill, version)
);
create index if not exists jarvis_learning_strategies_user_skill on public.jarvis_learning_strategies(user_id, skill, version desc);
create unique index if not exists jarvis_learning_one_active_strategy_per_skill on public.jarvis_learning_strategies(user_id, skill) where state = 'active';
alter table public.jarvis_learning_strategies enable row level security;
revoke all on public.jarvis_learning_strategies from anon, authenticated;

-- Keep already-created installations compatible when this migration is re-run
-- after the skill catalog gains the Security Dot.
alter table public.jarvis_learning_events drop constraint if exists jarvis_learning_events_skill_check;
alter table public.jarvis_learning_events add constraint jarvis_learning_events_skill_check
  check (skill in ('video','image','research','coding','business','personal','computer-control','language','security'));
alter table public.jarvis_learning_strategies drop constraint if exists jarvis_learning_strategies_skill_check;
alter table public.jarvis_learning_strategies add constraint jarvis_learning_strategies_skill_check
  check (skill in ('video','image','research','coding','business','personal','computer-control','language','security'));

create or replace function public.jarvis_learning_sync(p_events jsonb, p_strategies jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  item jsonb;
  v_events integer := 0;
  v_strategies integer := 0;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  -- Serialize same-account syncs so two devices cannot race strategy versions.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 500 then raise exception 'Invalid learning event batch'; end if;
  if jsonb_typeof(p_strategies) <> 'array' or jsonb_array_length(p_strategies) > 200 then raise exception 'Invalid strategy batch'; end if;
  for item in select value from jsonb_array_elements(p_events) loop
    if item->>'userId' <> v_user::text then raise exception 'Account mismatch'; end if;
    insert into public.jarvis_learning_events(id,user_id,skill,success,duration_ms,feedback,strategy_id,created_at)
    values ((item->>'id')::uuid,v_user,item->>'skill',(item->>'success')::boolean,nullif(item->>'durationMs','')::bigint,
      nullif(item->>'feedback',''),item->>'strategyId',to_timestamp((item->>'createdAt')::double precision / 1000))
    on conflict(id) do update set success=excluded.success,duration_ms=excluded.duration_ms,feedback=excluded.feedback
      where public.jarvis_learning_events.user_id = v_user;
    v_events := v_events + 1;
  end loop;
  for item in select value from jsonb_array_elements(p_strategies) order by (value->>'version')::integer loop
    if item->>'userId' <> v_user::text then raise exception 'Account mismatch'; end if;
    -- The greatest version remains active when an older offline device syncs.
    if item->>'state' = 'active' then
      update public.jarvis_learning_strategies
        set state = 'rolled_back'
        where user_id = v_user and skill = item->>'skill' and state = 'active'
          and version < (item->>'version')::integer;
      if exists (select 1 from public.jarvis_learning_strategies
        where user_id = v_user and skill = item->>'skill' and state = 'active'
          and version > (item->>'version')::integer) then
        item := jsonb_set(item, '{state}', '"rolled_back"'::jsonb);
      end if;
    end if;
    insert into public.jarvis_learning_strategies(id,user_id,skill,version,strategy_id,state,source,created_at)
    values ((item->>'id')::uuid,v_user,item->>'skill',(item->>'version')::integer,item->>'strategyId',item->>'state',item->>'source',to_timestamp((item->>'createdAt')::double precision / 1000))
    on conflict(user_id,skill,version) do update set strategy_id=excluded.strategy_id,state=excluded.state,source=excluded.source,created_at=excluded.created_at
      where excluded.created_at > public.jarvis_learning_strategies.created_at;
    v_strategies := v_strategies + 1;
  end loop;
  return jsonb_build_object('events',v_events,'strategies',v_strategies);
end;
$$;

create or replace function public.jarvis_learning_read()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_events jsonb; v_strategies jsonb;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'userId',user_id,'skill',skill,'success',success,'durationMs',duration_ms,'feedback',feedback,'strategyId',strategy_id,'createdAt',extract(epoch from created_at)*1000) order by created_at desc),'[]'::jsonb)
    into v_events from public.jarvis_learning_events where user_id=v_user;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'userId',user_id,'skill',skill,'version',version,'strategyId',strategy_id,'state',state,'source',source,'createdAt',extract(epoch from created_at)*1000) order by version desc),'[]'::jsonb)
    into v_strategies from public.jarvis_learning_strategies where user_id=v_user;
  return jsonb_build_object('events',v_events,'strategies',v_strategies);
end;
$$;
revoke all on function public.jarvis_learning_sync(jsonb,jsonb) from public, anon;
revoke all on function public.jarvis_learning_read() from public, anon;
grant execute on function public.jarvis_learning_sync(jsonb,jsonb) to authenticated;
grant execute on function public.jarvis_learning_read() to authenticated;
