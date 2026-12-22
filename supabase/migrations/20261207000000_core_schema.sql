-- Core schema for the Quorum POC: profiles (three visibility tiers), groups,
-- membership, trips, bookings, channel identities, link tokens, pending
-- imports, and agent cost logging.
--
-- Security model:
-- * Every table has row-level security enabled.
-- * Policies use small SECURITY DEFINER helper functions so they stay one
--   line each and never recurse through RLS.
-- * Multi-step changes (create group, join, leave) are SECURITY DEFINER
--   functions that check the caller themselves.
-- * Tables marked "server only" have RLS on and no policies: only the
--   service role (server code) can touch them.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.member_role as enum ('organizer', 'member');
create type public.ski_pref as enum ('none', 'ski', 'snowboard', 'both');
create type public.budget_band as enum ('low', 'medium', 'high');
create type public.trip_entry_mode as enum ('new', 'imported');
create type public.trip_status as enum ('draft', 'dates_locked', 'booked', 'done');
create type public.rsvp_status as enum ('in', 'out', 'maybe');
create type public.booking_kind as enum ('lodging', 'car', 'flight', 'activity', 'other');
create type public.channel_kind as enum ('telegram', 'webchat');

-- ---------------------------------------------------------------------------
-- Shared trigger: keep updated_at current
-- ---------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Validation helpers
-- ---------------------------------------------------------------------------

create function public.valid_airports(codes text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(bool_and(c ~ '^[A-Z]{3}$'), true)
    and coalesce(cardinality(codes), 0) <= 10
  from unnest(codes) as c;
$$;

create function public.valid_tags(tags text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(bool_and(char_length(t) between 1 and 40), true)
    and coalesce(cardinality(tags), 0) <= 30
  from unnest(tags) as t;
$$;

-- ---------------------------------------------------------------------------
-- Profiles, split by who may see each field
-- ---------------------------------------------------------------------------

-- Visible to the person and everyone who shares a group with them.
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  home_airports text[] not null default '{}' check (public.valid_airports(home_airports)),
  birth_month smallint check (birth_month between 1 and 12),
  birth_day smallint check (birth_day between 1 and 31),
  ski public.ski_pref,
  activities text[] not null default '{}' check (public.valid_tags(activities)),
  dietary text[] not null default '{}' check (public.valid_tags(dietary)),
  dietary_note text check (char_length(dietary_note) <= 500),
  -- First time the profile became complete. Never cleared, so the PRD's
  -- "finished within 48 hours" metric can be measured.
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((birth_month is null) = (birth_day is null))
);

-- Visible to the person and organizers of any group they're in.
create table public.profile_details (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text check (char_length(phone) <= 32),
  citizenship_country text check (citizenship_country ~ '^[A-Z]{2}$'),
  visa_note text check (char_length(visa_note) <= 500),
  budget_comfort public.budget_band,
  updated_at timestamptz not null default now()
);

-- Visible to the person only.
create table public.profile_private (
  user_id uuid primary key references auth.users (id) on delete cascade,
  birth_year smallint check (birth_year between 1900 and 2100),
  updated_at timestamptz not null default now()
);

-- Program name and balance only. Never an account number.
create table public.loyalty_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  program text not null check (char_length(program) between 1 and 80),
  balance integer not null check (balance >= 0),
  as_of date,
  created_at timestamptz not null default now()
);
create index loyalty_accounts_user_idx on public.loyalty_accounts (user_id);

-- Card product name only. Never a card number.
create table public.cards_held (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  product text not null check (char_length(product) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (user_id, product)
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger profile_details_updated_at before update on public.profile_details
  for each row execute function public.set_updated_at();
create trigger profile_private_updated_at before update on public.profile_private
  for each row execute function public.set_updated_at();

-- Every new account gets empty profile rows, so saving is always an update.
create function public.create_profile_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id) values (new.id);
  insert into public.profile_details (user_id) values (new.id);
  insert into public.profile_private (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.create_profile_rows();

-- Complete = display name, at least one home airport, and citizenship country.
create function public.profile_is_complete(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.profile_details d on d.user_id = p.user_id
    where p.user_id = p_user_id
      and char_length(trim(p.display_name)) > 0
      and cardinality(p.home_airports) > 0
      and d.citizenship_country is not null
  );
$$;
revoke all on function public.profile_is_complete(uuid) from public, anon, authenticated;

create function public.stamp_profile_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.profile_is_complete(new.user_id) then
    update public.profiles
      set completed_at = now()
      where user_id = new.user_id and completed_at is null;
  end if;
  return null;
end;
$$;

create trigger profiles_completion after insert or update on public.profiles
  for each row execute function public.stamp_profile_completion();
create trigger profile_details_completion after insert or update on public.profile_details
  for each row execute function public.stamp_profile_completion();

-- ---------------------------------------------------------------------------
-- Groups and membership
-- ---------------------------------------------------------------------------

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Kept apart from groups so only organizers can read the token.
create table public.group_invites (
  group_id uuid primary key references public.groups (id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  updated_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

-- A removed person can't rejoin through any invite until re-added.
create table public.group_removals (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  removed_by uuid references auth.users (id) on delete set null,
  removed_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Trips and bookings
-- ---------------------------------------------------------------------------

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  entry_mode public.trip_entry_mode not null,
  status public.trip_status not null default 'draft',
  rough_idea text check (char_length(rough_idea) <= 1000),
  destination text check (char_length(destination) <= 300),
  start_date date,
  end_date date,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date),
  check (status = 'draft' or (start_date is not null and end_date is not null))
);
create index trips_group_idx on public.trips (group_id);
create trigger trips_updated_at before update on public.trips
  for each row execute function public.set_updated_at();

create table public.trip_members (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  rsvp public.rsvp_status not null,
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create trigger trip_members_updated_at before update on public.trip_members
  for each row execute function public.set_updated_at();

create table public.trip_bookings (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  kind public.booking_kind not null,
  name text check (char_length(name) <= 200),
  address text check (char_length(address) <= 300),
  start_date date,
  end_date date,
  -- Integer minor units (cents for USD, yen for JPY) with an ISO currency.
  total_cost_minor bigint check (total_cost_minor >= 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  bedrooms smallint check (bedrooms between 0 and 100),
  beds smallint check (beds between 0 and 200),
  max_guests smallint check (max_guests between 0 and 500),
  check_in_time time,
  check_out_time time,
  notes text check (char_length(notes) <= 1000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date),
  check (total_cost_minor is null or currency is not null)
);
create index trip_bookings_trip_idx on public.trip_bookings (trip_id);

-- Organizers only: a code plus a guest name can open a reservation.
create table public.trip_booking_codes (
  booking_id uuid primary key references public.trip_bookings (id) on delete cascade,
  confirmation_code text not null check (char_length(confirmation_code) between 1 and 64)
);

-- ---------------------------------------------------------------------------
-- Channels, links, pending imports, agent cost log
-- ---------------------------------------------------------------------------

-- A person's identity on a chat channel (their Telegram user ID).
create table public.channel_identities (
  channel public.channel_kind not null,
  external_id text not null check (char_length(external_id) between 1 and 64),
  user_id uuid not null references auth.users (id) on delete cascade,
  external_name text check (char_length(external_name) <= 120),
  created_at timestamptz not null default now(),
  primary key (channel, external_id),
  unique (user_id, channel)
);

-- Which chat (a Telegram group) belongs to which Quorum group.
create table public.group_channels (
  channel public.channel_kind not null,
  external_chat_id text not null check (char_length(external_chat_id) between 1 and 64),
  group_id uuid not null references public.groups (id) on delete cascade,
  join_code text not null unique default encode(extensions.gen_random_bytes(9), 'hex'),
  bound_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (channel, external_chat_id),
  unique (group_id, channel)
);

-- Single-use sign-in links. Server only; only the SHA-256 hash is stored.
create table public.link_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  destination text not null check (destination ~ '^/[A-Za-z0-9/_\-?=&]*$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index link_tokens_user_idx on public.link_tokens (user_id);

-- Extracted booking fields waiting for an organizer to confirm. Never the
-- raw pasted text.
create table public.pending_imports (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  trip_id uuid references public.trips (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  fields jsonb not null,
  expires_at timestamptz not null default now() + interval '24 hours',
  created_at timestamptz not null default now()
);
create index pending_imports_group_idx on public.pending_imports (group_id);

-- One row per model call, for the daily cap and cost tracking. Server only.
create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups (id) on delete set null,
  user_id uuid references auth.users (id) on delete set null,
  channel public.channel_kind not null,
  model text not null,
  input_tokens integer not null default 0,
  cached_input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  created_at timestamptz not null default now()
);
create index agent_runs_group_day_idx on public.agent_runs (group_id, created_at);

-- ---------------------------------------------------------------------------
-- Policy helpers (SECURITY DEFINER so policies don't recurse through RLS)
-- ---------------------------------------------------------------------------

create function public.is_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = (select auth.uid())
  );
$$;

create function public.is_group_organizer(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id
      and user_id = (select auth.uid())
      and role = 'organizer'
  );
$$;

-- True when the caller and p_user_id are in at least one group together.
create function public.shares_group_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.group_members me
    join public.group_members them on them.group_id = me.group_id
    where me.user_id = (select auth.uid()) and them.user_id = p_user_id
  );
$$;

-- True when the caller organizes a group that p_user_id is in.
create function public.is_organizer_of(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.group_members me
    join public.group_members them on them.group_id = me.group_id
    where me.user_id = (select auth.uid())
      and me.role = 'organizer'
      and them.user_id = p_user_id
  );
$$;

create function public.trip_group(p_trip_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select group_id from public.trips where id = p_trip_id;
$$;

create function public.booking_group(p_booking_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.group_id
  from public.trip_bookings b
  join public.trips t on t.id = b.trip_id
  where b.id = p_booking_id;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.profile_details enable row level security;
alter table public.profile_private enable row level security;
alter table public.loyalty_accounts enable row level security;
alter table public.cards_held enable row level security;
alter table public.groups enable row level security;
alter table public.group_invites enable row level security;
alter table public.group_members enable row level security;
alter table public.group_removals enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_bookings enable row level security;
alter table public.trip_booking_codes enable row level security;
alter table public.channel_identities enable row level security;
alter table public.group_channels enable row level security;
alter table public.link_tokens enable row level security;
alter table public.pending_imports enable row level security;
alter table public.agent_runs enable row level security;

-- Signed-out visitors get nothing from any table.
revoke all on all tables in schema public from anon;

-- profiles: everyone who shares a group reads; only the owner writes.
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or public.shares_group_with(user_id));
create policy profiles_update on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- profile_details: owner and their organizers read; only the owner writes.
create policy profile_details_select on public.profile_details for select to authenticated
  using (user_id = (select auth.uid()) or public.is_organizer_of(user_id));
create policy profile_details_update on public.profile_details for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- profile_private, loyalty, cards: owner only.
create policy profile_private_select on public.profile_private for select to authenticated
  using (user_id = (select auth.uid()));
create policy profile_private_update on public.profile_private for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy loyalty_owner on public.loyalty_accounts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy cards_owner on public.cards_held for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- groups: members read, organizers rename. Create and delete go through functions.
create policy groups_select on public.groups for select to authenticated
  using (public.is_group_member(id));
create policy groups_update on public.groups for update to authenticated
  using (public.is_group_organizer(id)) with check (public.is_group_organizer(id));

create policy group_invites_select on public.group_invites for select to authenticated
  using (public.is_group_organizer(group_id));

create policy group_members_select on public.group_members for select to authenticated
  using (public.is_group_member(group_id));

create policy group_removals_select on public.group_removals for select to authenticated
  using (public.is_group_organizer(group_id));

-- trips: members read; organizers write.
create policy trips_select on public.trips for select to authenticated
  using (public.is_group_member(group_id));
create policy trips_insert on public.trips for insert to authenticated
  with check (public.is_group_organizer(group_id) and created_by = (select auth.uid()));
create policy trips_update on public.trips for update to authenticated
  using (public.is_group_organizer(group_id)) with check (public.is_group_organizer(group_id));
create policy trips_delete on public.trips for delete to authenticated
  using (public.is_group_organizer(group_id));

-- trip_members: members read; each person writes only their own RSVP.
create policy trip_members_select on public.trip_members for select to authenticated
  using (public.is_group_member(public.trip_group(trip_id)));
create policy trip_members_insert on public.trip_members for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_group_member(public.trip_group(trip_id)));
create policy trip_members_update on public.trip_members for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_group_member(public.trip_group(trip_id)));
create policy trip_members_delete on public.trip_members for delete to authenticated
  using (user_id = (select auth.uid()));

-- trip_bookings: members read; organizers write.
create policy trip_bookings_select on public.trip_bookings for select to authenticated
  using (public.is_group_member(public.trip_group(trip_id)));
create policy trip_bookings_insert on public.trip_bookings for insert to authenticated
  with check (public.is_group_organizer(public.trip_group(trip_id)) and created_by = (select auth.uid()));
create policy trip_bookings_update on public.trip_bookings for update to authenticated
  using (public.is_group_organizer(public.trip_group(trip_id)))
  with check (public.is_group_organizer(public.trip_group(trip_id)));
create policy trip_bookings_delete on public.trip_bookings for delete to authenticated
  using (public.is_group_organizer(public.trip_group(trip_id)));

-- trip_booking_codes: organizers only, for everything.
create policy trip_booking_codes_organizer on public.trip_booking_codes for all to authenticated
  using (public.is_group_organizer(public.booking_group(booking_id)))
  with check (public.is_group_organizer(public.booking_group(booking_id)));

-- channel_identities: people see their own. Written by the server.
create policy channel_identities_select on public.channel_identities for select to authenticated
  using (user_id = (select auth.uid()));

-- group_channels: members see which chat their group is bound to. Written by the server.
create policy group_channels_select on public.group_channels for select to authenticated
  using (public.is_group_member(group_id));

-- pending_imports: any member can stage one; organizers and the creator read
-- and discard. Confirming goes through a function that requires an organizer.
create policy pending_imports_insert on public.pending_imports for insert to authenticated
  with check (public.is_group_member(group_id) and created_by = (select auth.uid()));
create policy pending_imports_select on public.pending_imports for select to authenticated
  using (public.is_group_organizer(group_id) or created_by = (select auth.uid()));
create policy pending_imports_delete on public.pending_imports for delete to authenticated
  using (public.is_group_organizer(group_id) or created_by = (select auth.uid()));

-- link_tokens and agent_runs: no policies. Server only.

-- ---------------------------------------------------------------------------
-- Multi-step actions
-- ---------------------------------------------------------------------------

-- Creates a group with the caller as its first organizer.
create function public.create_group(p_name text)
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
  insert into public.groups (name, created_by) values (trim(p_name), v_user)
    returning id into v_group;
  insert into public.group_members (group_id, user_id, role)
    values (v_group, v_user, 'organizer');
  insert into public.group_invites (group_id) values (v_group);
  return v_group;
end;
$$;

-- Joins the group behind an invite token. Refuses removed people. Joining a
-- group you're already in is a no-op.
create function public.join_group(p_token text)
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
  insert into public.group_members (group_id, user_id, role)
    values (v_group, v_user, 'member')
    on conflict (group_id, user_id) do nothing;
  return v_group;
end;
$$;

-- Replaces the invite token; the old link stops working immediately.
create function public.regenerate_invite(p_group_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
begin
  if not public.is_group_organizer(p_group_id) then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  update public.group_invites
    set token = encode(extensions.gen_random_bytes(18), 'hex'), updated_at = now()
    where group_id = p_group_id
    returning token into v_token;
  return v_token;
end;
$$;

-- Leaves a group and drops the caller's RSVPs for its trips. The only
-- organizer can't leave.
create function public.leave_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if not public.is_group_member(p_group_id) then
    raise exception 'not a member' using errcode = '42501';
  end if;
  if public.is_group_organizer(p_group_id) and (
    select count(*) from public.group_members
    where group_id = p_group_id and role = 'organizer'
  ) = 1 then
    raise exception 'only organizer' using errcode = '42501';
  end if;
  delete from public.trip_members
    where user_id = v_user
      and trip_id in (select id from public.trips where group_id = p_group_id);
  delete from public.group_members where group_id = p_group_id and user_id = v_user;
end;
$$;

-- Groups where the caller is the only organizer. Account deletion is blocked
-- while this returns any rows.
create function public.groups_blocking_account_deletion()
returns table (group_id uuid, group_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name
  from public.groups g
  join public.group_members me
    on me.group_id = g.id and me.user_id = (select auth.uid()) and me.role = 'organizer'
  where (
    select count(*) from public.group_members o
    where o.group_id = g.id and o.role = 'organizer'
  ) = 1;
$$;

-- Organizer view: each member's name and whether their profile is complete.
-- Returns only a boolean for completeness, never the underlying fields.
create function public.profile_completion_for_group(p_group_id uuid)
returns table (user_id uuid, display_name text, role public.member_role, is_complete boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_group_organizer(p_group_id) then
    raise exception 'organizers only' using errcode = '42501';
  end if;
  return query
    select m.user_id, p.display_name, m.role, public.profile_is_complete(m.user_id)
    from public.group_members m
    join public.profiles p on p.user_id = m.user_id
    where m.group_id = p_group_id
    order by p.display_name;
end;
$$;

-- Function execute rights: signed-in users only, and only the ones meant
-- to be called directly.
revoke all on function
  public.create_group(text),
  public.join_group(text),
  public.regenerate_invite(uuid),
  public.leave_group(uuid),
  public.groups_blocking_account_deletion(),
  public.profile_completion_for_group(uuid),
  public.is_group_member(uuid),
  public.is_group_organizer(uuid),
  public.shares_group_with(uuid),
  public.is_organizer_of(uuid),
  public.trip_group(uuid),
  public.booking_group(uuid),
  public.create_profile_rows(),
  public.stamp_profile_completion()
from public, anon;

grant execute on function
  public.create_group(text),
  public.join_group(text),
  public.regenerate_invite(uuid),
  public.leave_group(uuid),
  public.groups_blocking_account_deletion(),
  public.profile_completion_for_group(uuid),
  public.is_group_member(uuid),
  public.is_group_organizer(uuid),
  public.shares_group_with(uuid),
  public.is_organizer_of(uuid),
  public.trip_group(uuid),
  public.booking_group(uuid)
to authenticated;
