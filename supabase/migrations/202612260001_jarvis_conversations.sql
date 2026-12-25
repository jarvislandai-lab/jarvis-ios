create table if not exists public.jarvis_conversations (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  title text not null default 'New conversation',
  dot text not null default 'chat' check (dot in ('chat', 'jarvis', 'research', 'code', 'business', 'security', 'computer', 'personal')),
  messages jsonb not null default '[]'::jsonb check (jsonb_typeof(messages) = 'array'),
  updated_at timestamptz not null default now(),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists jarvis_conversations_owner_updated_idx
  on public.jarvis_conversations (user_id, updated_at desc);

alter table public.jarvis_conversations enable row level security;
alter table public.jarvis_conversations force row level security;

drop policy if exists "Users read their own JARVIS conversations" on public.jarvis_conversations;
create policy "Users read their own JARVIS conversations"
  on public.jarvis_conversations for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users create their own JARVIS conversations" on public.jarvis_conversations;
create policy "Users create their own JARVIS conversations"
  on public.jarvis_conversations for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users update their own JARVIS conversations" on public.jarvis_conversations;
create policy "Users update their own JARVIS conversations"
  on public.jarvis_conversations for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users delete their own JARVIS conversations" on public.jarvis_conversations;
create policy "Users delete their own JARVIS conversations"
  on public.jarvis_conversations for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.jarvis_conversations from anon;
grant select, insert, update, delete on public.jarvis_conversations to authenticated;
