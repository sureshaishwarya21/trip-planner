-- iMessage onboarding (docs/specs/agent-poc.md sections 7 and 16).

-- A rough per-person budget the organizer gives when starting a trip.
alter table public.trips
  add column budget_per_person_minor bigint check (budget_per_person_minor >= 0),
  add column budget_currency text check (budget_currency ~ '^[A-Z]{3}$'),
  add constraint trips_budget_currency check (budget_per_person_minor is null or budget_currency is not null);

-- Who each person is paying for on this trip. Cost splitting reads it later.
-- A membership row can now exist before an RSVP, so rsvp becomes optional.
create type public.paying_for as enum ('self', 'self_plus', 'covered');
alter table public.trip_members
  alter column rsvp drop not null,
  add column paying_for public.paying_for,
  -- Names of the others they pay for (self_plus), as they wrote them.
  add column paying_for_names text[] not null default '{}'
    check (cardinality(paying_for_names) <= 10),
  -- Who covers them (covered), as they wrote it, if they said.
  add column covered_by text check (char_length(covered_by) <= 120),
  add constraint trip_members_paying_for_shape check (
    (paying_for = 'self_plus' or cardinality(paying_for_names) = 0)
    and (paying_for = 'covered' or covered_by is null)
  );

-- People the organizer listed before the group chat exists. Organizers only:
-- these are phone numbers of people who haven't agreed to anything yet.
create table public.invitees (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  phone text not null check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  confirmed_at timestamptz,
  joined_user_id uuid references auth.users (id) on delete set null,
  added_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (group_id, phone)
);
alter table public.invitees enable row level security;
create policy invitees_select on public.invitees for select to authenticated
  using (public.is_group_organizer(group_id));
create policy invitees_insert on public.invitees for insert to authenticated
  with check (public.is_group_organizer(group_id) and added_by = (select auth.uid()));
create policy invitees_update on public.invitees for update to authenticated
  using (public.is_group_organizer(group_id)) with check (public.is_group_organizer(group_id));
create policy invitees_delete on public.invitees for delete to authenticated
  using (public.is_group_organizer(group_id));

-- Setup answers gathered in the 1:1 conversation. Nothing reaches the profile
-- until the person confirms on the web page; then the draft is deleted.
create table public.profile_drafts (
  user_id uuid not null references auth.users (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  fields jsonb not null default '{}'::jsonb check (pg_column_size(fields) <= 8000),
  expires_at timestamptz not null default now() + interval '7 days',
  updated_at timestamptz not null default now(),
  primary key (user_id, group_id)
);
create trigger profile_drafts_updated_at before update on public.profile_drafts
  for each row execute function public.set_updated_at();
alter table public.profile_drafts enable row level security;
create policy profile_drafts_owner on public.profile_drafts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_group_member(group_id));

-- Numbers that replied STOP. Never messaged again. No client access at all:
-- only the server's channel adapter reads and writes it.
create table public.messaging_opt_outs (
  phone text primary key check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  created_at timestamptz not null default now()
);
alter table public.messaging_opt_outs enable row level security;
revoke all on public.messaging_opt_outs from anon, authenticated;
