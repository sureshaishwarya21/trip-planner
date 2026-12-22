-- Wave 1 (docs/specs/build-plan.md): QA blockers, PM decisions D1 to D4, two-layer setup questions.

-- ---------------------------------------------------------------------------
-- QA H1: a conversation row belongs to its owner. It used to be keyed by the
-- external thread ID (a phone number or a user ID), so anyone could insert a
-- row for someone else's number and block their conversation. One row per
-- person per channel now; the external ID is no longer part of the key.
-- ---------------------------------------------------------------------------
delete from public.agent_threads a
  using public.agent_threads b
  where a.channel = b.channel and a.user_id = b.user_id and a.updated_at < b.updated_at;
alter table public.agent_threads drop constraint agent_threads_pkey;
alter table public.agent_threads drop column external_id;
alter table public.agent_threads add primary key (channel, user_id);
drop index if exists public.agent_threads_user_idx;

-- ---------------------------------------------------------------------------
-- Core profile: pace (asked once, reused across trips) and accessibility needs
-- (web only, organizer tier, like budget comfort).
-- ---------------------------------------------------------------------------
create type public.pace_pref as enum ('chill', 'balanced', 'packed');
alter table public.profiles add column pace public.pace_pref;
alter table public.profile_details add column accessibility_note text check (char_length(accessibility_note) <= 500);

-- ---------------------------------------------------------------------------
-- Trip shape, used to pick the question templates and decide what to ask.
-- D3: citizenship and the visa note are asked only when international.
-- ---------------------------------------------------------------------------
alter table public.trips
  add column has_lodging boolean not null default true,
  add column needs_flights boolean not null default false,
  add column international boolean not null default false,
  add column questions_status text not null default 'none' check (questions_status in ('none', 'draft', 'approved'));

-- Trip questions: 4 to 8 per trip, checkbox (multi) or single choice, drafted
-- from templates plus the model, and approved by an organizer before members
-- see them.
create table public.trip_questions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  position smallint not null check (position between 0 and 20),
  -- Stable keys (rooming, driving, activities, gear, ...) let the dashboard aggregate.
  key text not null check (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  prompt text not null check (char_length(trim(prompt)) between 1 and 200),
  kind text not null check (kind in ('multi', 'single')),
  options text[] not null check (cardinality(options) between 2 and 12 and public.valid_tags(options)),
  allow_other boolean not null default true,
  created_at timestamptz not null default now(),
  unique (trip_id, key)
);
create index trip_questions_trip_idx on public.trip_questions (trip_id, position);
alter table public.trip_questions enable row level security;

-- public.trip_group(trip_id) comes from the core schema.

create policy trip_questions_select on public.trip_questions for select to authenticated
  using (
    public.is_group_organizer(public.trip_group(trip_id))
    or (public.is_group_member(public.trip_group(trip_id))
        and exists (select 1 from public.trips t where t.id = trip_id and t.questions_status = 'approved'))
  );
create policy trip_questions_insert on public.trip_questions for insert to authenticated
  with check (public.is_group_organizer(public.trip_group(trip_id)));
create policy trip_questions_update on public.trip_questions for update to authenticated
  using (public.is_group_organizer(public.trip_group(trip_id)))
  with check (public.is_group_organizer(public.trip_group(trip_id)));
create policy trip_questions_delete on public.trip_questions for delete to authenticated
  using (public.is_group_organizer(public.trip_group(trip_id)));
grant select, insert, update, delete on public.trip_questions to authenticated, service_role;

-- Each person's answers for one trip: { question key: [choices] }. Readable by
-- the person and the group's organizers; members see only the dashboard totals
-- organizers see, never each other's answers.
create table public.trip_answers (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) <= 8000),
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create trigger trip_answers_updated_at before update on public.trip_answers
  for each row execute function public.set_updated_at();
alter table public.trip_answers enable row level security;
create policy trip_answers_select on public.trip_answers for select to authenticated
  using (user_id = (select auth.uid()) or public.is_group_organizer(public.trip_group(trip_id)));
create policy trip_answers_insert on public.trip_answers for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_group_member(public.trip_group(trip_id)));
create policy trip_answers_update on public.trip_answers for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_group_member(public.trip_group(trip_id)));
create policy trip_answers_delete on public.trip_answers for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.trip_answers to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- D2: joining by the web link creates a request. The person sees nothing
-- about the group until an organizer approves. People on the invite list
-- join by text with the group's code, through the server (see inbound.ts).
-- ---------------------------------------------------------------------------
create table public.group_join_requests (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.group_join_requests enable row level security;
create policy group_join_requests_select on public.group_join_requests for select to authenticated
  using (user_id = (select auth.uid()) or public.is_group_organizer(group_id));
create policy group_join_requests_delete on public.group_join_requests for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_group_organizer(group_id));
grant select, delete on public.group_join_requests to authenticated;
grant select, insert, update, delete on public.group_join_requests to service_role;

-- A requester's name and email are visible to the organizers who decide.
create function public.list_join_requests(p_group_id uuid)
returns table (user_id uuid, display_name text, email text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.user_id, coalesce(p.display_name, ''),
         case when u.email like '%@users.invalid' then null else u.email end,
         r.created_at
  from public.group_join_requests r
  join auth.users u on u.id = r.user_id
  left join public.profiles p on p.user_id = r.user_id
  where r.group_id = p_group_id and public.is_group_organizer(p_group_id)
  order by r.created_at;
$$;
revoke execute on function public.list_join_requests(uuid) from public;
grant execute on function public.list_join_requests(uuid) to authenticated, service_role;

-- The web join: returns 'member' if already in, 'requested' otherwise.
create or replace function public.join_group(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_group uuid;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  select group_id into v_group from public.group_invites where token = p_token;
  if v_group is null then
    raise exception 'invalid invite' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.group_removals where group_id = v_group and user_id = v_user) then
    raise exception 'removed from group' using errcode = '42501';
  end if;
  if not exists (select 1 from public.group_members where group_id = v_group and user_id = v_user) then
    insert into public.group_join_requests (group_id, user_id) values (v_group, v_user)
      on conflict (group_id, user_id) do nothing;
  end if;
  return v_group;
end;
$$;

create function public.decide_join_request(p_group_id uuid, p_user_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_group_organizer(p_group_id) then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.group_join_requests where group_id = p_group_id and user_id = p_user_id) then
    raise exception 'no such request' using errcode = 'P0002';
  end if;
  delete from public.group_join_requests where group_id = p_group_id and user_id = p_user_id;
  if p_approve then
    insert into public.group_members (group_id, user_id, role) values (p_group_id, p_user_id, 'member')
      on conflict (group_id, user_id) do nothing;
  end if;
end;
$$;
revoke execute on function public.decide_join_request(uuid, uuid, boolean) from public;
grant execute on function public.decide_join_request(uuid, uuid, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- D1: spend guards. Each model call records what it cost, so the app can
-- hold a monthly ceiling under the account's limit and per-person caps.
-- ---------------------------------------------------------------------------
alter table public.agent_runs
  add column kind text not null default 'chat' check (kind in ('chat', 'import', 'questions', 'calendar', 'suggestions', 'itinerary')),
  add column cost_microusd bigint not null default 0 check (cost_microusd >= 0);
create index agent_runs_user_day_idx on public.agent_runs (user_id, created_at);
create index agent_runs_created_idx on public.agent_runs (created_at);

-- One row per cap hit per day, so the organizer is told once, not every message.
create table public.spend_alerts (
  group_id uuid references public.groups (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  cap text not null check (cap in ('person_daily', 'group_daily', 'monthly')),
  day date not null default current_date,
  created_at timestamptz not null default now(),
  unique nulls not distinct (group_id, user_id, cap, day)
);
alter table public.spend_alerts enable row level security;
grant select, insert, update, delete on public.spend_alerts to service_role;
-- Server only: no grant to authenticated.

-- What an organizer sees on the dashboard: this group's model calls in the
-- last 24 hours, its spend this month, everyone's spend this month (against
-- the app's ceiling), and today's cap hits. No personal data.
create function public.group_usage(p_group_id uuid)
returns table (calls_today integer, group_month_microusd bigint, all_month_microusd bigint, caps_hit_today text[])
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from public.agent_runs where group_id = p_group_id and created_at > now() - interval '24 hours'),
    (select coalesce(sum(cost_microusd), 0)::bigint from public.agent_runs where group_id = p_group_id and created_at >= date_trunc('month', now())),
    (select coalesce(sum(cost_microusd), 0)::bigint from public.agent_runs where created_at >= date_trunc('month', now())),
    (select coalesce(array_agg(distinct cap), '{}') from public.spend_alerts where group_id = p_group_id and day = current_date)
  where public.is_group_organizer(p_group_id);
$$;
revoke execute on function public.group_usage(uuid) from public;
grant execute on function public.group_usage(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- D4: STOP stops texts only; the person stays on the trip. Organizers see
-- who has texts turned off, so they know to reach them another way.
-- ---------------------------------------------------------------------------
create function public.group_texts_off(p_group_id uuid)
returns table (user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id
  from public.group_members m
  join public.channel_identities ci on ci.user_id = m.user_id and ci.channel = 'imessage'
  join public.messaging_opt_outs o on o.phone = ci.external_id
  where m.group_id = p_group_id and public.is_group_organizer(p_group_id);
$$;
revoke execute on function public.group_texts_off(uuid) from public;
grant execute on function public.group_texts_off(uuid) to authenticated, service_role;

-- The invite page also says when the person has a request waiting.
drop function public.invite_preview(text);
create function public.invite_preview(p_token text)
returns table (group_id uuid, group_name text, already_member boolean, removed boolean, requested boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id,
         g.name,
         exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = (select auth.uid())),
         exists (select 1 from public.group_removals r where r.group_id = g.id and r.user_id = (select auth.uid())),
         exists (select 1 from public.group_join_requests q where q.group_id = g.id and q.user_id = (select auth.uid()))
  from public.group_invites i
  join public.groups g on g.id = i.group_id
  where i.token = p_token;
$$;
revoke all on function public.invite_preview(text) from public, anon;
grant execute on function public.invite_preview(text) to authenticated, service_role;

-- D3: citizenship is asked only for international trips, so it no longer
-- decides whether a profile is complete. Name and a home airport do.
create or replace function public.profile_is_complete(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = p_user_id
      and char_length(trim(p.display_name)) > 0
      and cardinality(p.home_airports) > 0
  );
$$;
