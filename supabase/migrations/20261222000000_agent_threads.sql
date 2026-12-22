-- One row per private conversation with the agent (an iMessage 1:1 thread or
-- a person's web chat). It holds structured state and the agent's own last
-- message, never anything the person wrote: their answers go to
-- profile_drafts, trips and invitees as structured fields.
create table public.agent_threads (
  channel public.channel_kind not null,
  external_id text not null check (char_length(external_id) between 1 and 64),
  user_id uuid not null references auth.users (id) on delete cascade,
  group_id uuid references public.groups (id) on delete set null,
  last_agent_message text check (char_length(last_agent_message) <= 2000),
  updated_at timestamptz not null default now(),
  primary key (channel, external_id)
);
create index agent_threads_user_idx on public.agent_threads (user_id);
create trigger agent_threads_updated_at before update on public.agent_threads
  for each row execute function public.set_updated_at();
alter table public.agent_threads enable row level security;
create policy agent_threads_owner_select on public.agent_threads for select to authenticated
  using (user_id = (select auth.uid()));
create policy agent_threads_owner_insert on public.agent_threads for insert to authenticated
  with check (user_id = (select auth.uid()) and (group_id is null or public.is_group_member(group_id)));
create policy agent_threads_owner_update on public.agent_threads for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (group_id is null or public.is_group_member(group_id)));
create policy agent_threads_owner_delete on public.agent_threads for delete to authenticated
  using (user_id = (select auth.uid()));
