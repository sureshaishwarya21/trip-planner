-- Wave 2 (docs/specs/build-plan.md): calendars, availability, date votes,
-- suggestions, and a trip calendar feed.
--
-- Privacy model (PM, Dec 22):
-- - Calendars give free/busy by day. Event titles are read only when the
--   person turns on the smarter read, are classified, then discarded. Only a
--   fixed label (work, travel, family, event, other) can be kept.
-- - Each person picks who sees why they're busy: name and reason, name only
--   (default), or anonymous. Anonymous people never appear by name, even to
--   organizers; organizers get them only as group totals.
-- - No client reads another person's availability rows. Organizers read the
--   grid through the functions below, which apply each person's choice.

-- ---------------------------------------------------------------------------
-- Trip date planning settings.
-- ---------------------------------------------------------------------------
alter table public.trips
  add column window_start date,
  add column window_end date,
  add column trip_nights smallint check (trip_nights between 1 and 21),
  add column min_people smallint check (min_people between 1 and 200),
  add column dates_status text not null default 'none' check (dates_status in ('none', 'voting', 'locked')),
  -- A capability token for the read-only trip calendar feed (.ics).
  add column ics_token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  add constraint trips_window_order check (window_end is null or window_start is null or window_end >= window_start),
  add constraint trips_window_length check (window_end is null or window_start is null or window_end - window_start <= 180);

-- When the person last gave availability for this trip, and whether they
-- listed free days (unlisted days then count as busy), as Apple users do by text.
alter table public.trip_members
  add column availability_set_at timestamptz,
  add column free_days_only boolean not null default false;

-- ---------------------------------------------------------------------------
-- Per-person calendar choices. Only the person reads or writes them.
-- ---------------------------------------------------------------------------
create table public.calendar_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  privacy text not null default 'name_only' check (privacy in ('name_reason', 'name_only', 'anonymous')),
  -- Smarter read: titles classified then discarded. Off by default.
  smart_read boolean not null default false,
  updated_at timestamptz not null default now()
);
create trigger calendar_prefs_updated_at before update on public.calendar_prefs
  for each row execute function public.set_updated_at();
alter table public.calendar_prefs enable row level security;
create policy calendar_prefs_own on public.calendar_prefs for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.calendar_prefs to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Calendar connections: the encrypted refresh token or iCal URL. Server only:
-- no client can read or write this table. The person sees their status
-- through my_calendar_connections().
-- ---------------------------------------------------------------------------
create table public.calendar_connections (
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('google', 'ical')),
  secret_enc text not null check (char_length(secret_enc) between 20 and 4000),
  last_synced_at timestamptz,
  last_error text check (char_length(last_error) <= 200),
  created_at timestamptz not null default now(),
  primary key (user_id, provider)
);
alter table public.calendar_connections enable row level security;
revoke all on table public.calendar_connections from anon, authenticated;
grant all on table public.calendar_connections to service_role;

create function public.my_calendar_connections()
returns table (provider text, last_synced_at timestamptz, last_error text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.provider, c.last_synced_at, c.last_error
  from public.calendar_connections c
  where c.user_id = (select auth.uid());
$$;
revoke execute on function public.my_calendar_connections() from public;
grant execute on function public.my_calendar_connections() to authenticated, service_role;

-- The person can disconnect, which also drops what that calendar gave.
create function public.disconnect_calendar(p_provider text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.calendar_connections where user_id = (select auth.uid()) and provider = p_provider;
  delete from public.availability_days where user_id = (select auth.uid()) and source = p_provider;
end;
$$;
revoke execute on function public.disconnect_calendar(text) from public;
grant execute on function public.disconnect_calendar(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Availability by day. The person writes their own manual and texted days;
-- calendar rows are written by the server after a sync.
-- ---------------------------------------------------------------------------
create table public.availability_days (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  status text not null check (status in ('busy', 'soft', 'free')),
  label text check (label in ('work', 'travel', 'family', 'event', 'other')),
  source text not null check (source in ('google', 'ical', 'manual', 'text')),
  primary key (trip_id, user_id, day, source)
);
create index availability_days_trip_idx on public.availability_days (trip_id, day);
alter table public.availability_days enable row level security;
create policy availability_days_select on public.availability_days for select to authenticated
  using (user_id = (select auth.uid()));
create policy availability_days_insert on public.availability_days for insert to authenticated
  with check (user_id = (select auth.uid()) and source in ('manual', 'text') and label is null
              and public.is_group_member(public.trip_group(trip_id)));
create policy availability_days_update on public.availability_days for update to authenticated
  using (user_id = (select auth.uid()) and source in ('manual', 'text'))
  with check (user_id = (select auth.uid()) and source in ('manual', 'text') and label is null);
create policy availability_days_delete on public.availability_days for delete to authenticated
  using (user_id = (select auth.uid()) and source in ('manual', 'text'));
grant select, insert, update, delete on public.availability_days to authenticated, service_role;

-- Everyone who gave availability, one row per person per day of the trip's
-- window, with their privacy choice. Internal: not callable by clients.
create function public.availability_grid(p_trip_id uuid)
returns table (user_id uuid, day date, status text, label text, privacy text)
language sql
stable
security definer
set search_path = ''
as $$
  with t as (
    select window_start, window_end from public.trips where id = p_trip_id
  ), people as (
    select m.user_id, m.free_days_only, coalesce(cp.privacy, 'name_only') as privacy
    from public.trip_members m
    left join public.calendar_prefs cp on cp.user_id = m.user_id
    where m.trip_id = p_trip_id and m.availability_set_at is not null and coalesce(m.rsvp::text, '') <> 'out'
  ), days as (
    select d::date as day from t, generate_series(t.window_start, t.window_end, interval '1 day') d
  ), rows as (
    select p.user_id, d.day, p.privacy, p.free_days_only,
      bool_or(a.status = 'busy') as any_busy,
      bool_or(a.status = 'soft') as any_soft,
      bool_or(a.status = 'free') as any_free,
      (array_agg(a.label order by case a.status when 'busy' then 0 when 'soft' then 1 else 2 end) filter (where a.label is not null))[1] as label
    from people p cross join days d
    left join public.availability_days a on a.trip_id = p_trip_id and a.user_id = p.user_id and a.day = d.day
    group by p.user_id, d.day, p.privacy, p.free_days_only
  )
  select r.user_id, r.day,
    case
      when coalesce(r.any_busy, false) then 'busy'
      when coalesce(r.any_soft, false) then 'soft'
      when r.free_days_only and not coalesce(r.any_free, false) then 'busy'
      else 'free'
    end,
    r.label, r.privacy
  from rows r;
$$;
revoke execute on function public.availability_grid(uuid) from public, anon, authenticated;
grant execute on function public.availability_grid(uuid) to service_role;

-- Organizers: named people only. The reason label shows only for people who
-- chose name and reason. Anonymous people are left out here.
create function public.trip_availability(p_trip_id uuid)
returns table (user_id uuid, display_name text, day date, status text, label text)
language sql
stable
security definer
set search_path = ''
as $$
  select g.user_id, coalesce(nullif(p.display_name, ''), 'Someone'), g.day, g.status,
         case when g.privacy = 'name_reason' then g.label end
  from public.availability_grid(p_trip_id) g
  left join public.profiles p on p.user_id = g.user_id
  where g.privacy <> 'anonymous' and public.is_group_organizer(public.trip_group(p_trip_id));
$$;
revoke execute on function public.trip_availability(uuid) from public;
grant execute on function public.trip_availability(uuid) to authenticated, service_role;

-- Organizers: anonymous people as totals per day.
create function public.trip_anonymous_days(p_trip_id uuid)
returns table (day date, busy integer, soft integer, free integer)
language sql
stable
security definer
set search_path = ''
as $$
  select g.day,
    count(*) filter (where g.status = 'busy')::int,
    count(*) filter (where g.status = 'soft')::int,
    count(*) filter (where g.status = 'free')::int
  from public.availability_grid(p_trip_id) g
  where g.privacy = 'anonymous' and public.is_group_organizer(public.trip_group(p_trip_id))
  group by g.day;
$$;
revoke execute on function public.trip_anonymous_days(uuid) from public;
grant execute on function public.trip_anonymous_days(uuid) to authenticated, service_role;

-- Organizers: anonymous people as totals per window of p_nights nights
-- (p_nights + 1 days), so a window's count never needs anyone's own days.
create function public.trip_anonymous_windows(p_trip_id uuid, p_nights integer)
returns table (start_day date, free integer, soft integer, busy integer)
language sql
stable
security definer
set search_path = ''
as $$
  with g as (
    select * from public.availability_grid(p_trip_id) where privacy = 'anonymous'
  ), starts as (
    select distinct day as start_day from g
  ), per as (
    select s.start_day, g.user_id,
      count(*) as days,
      bool_or(g.status = 'busy') as any_busy,
      bool_or(g.status = 'soft') as any_soft
    from starts s
    join g on g.day between s.start_day and s.start_day + p_nights
    group by s.start_day, g.user_id
  )
  select per.start_day,
    count(*) filter (where not any_busy and not any_soft)::int,
    count(*) filter (where not any_busy and any_soft)::int,
    count(*) filter (where any_busy)::int
  from per
  where per.days = p_nights + 1
    and p_nights between 1 and 21
    and public.is_group_organizer(public.trip_group(p_trip_id))
  group by per.start_day;
$$;
revoke execute on function public.trip_anonymous_windows(uuid, integer) from public;
grant execute on function public.trip_anonymous_windows(uuid, integer) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Date options sent to a vote, and votes. Members see options once voting
-- starts; each person writes only their own vote; organizers see every vote.
-- ---------------------------------------------------------------------------
create table public.date_options (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  position smallint not null check (position between 0 and 4),
  created_at timestamptz not null default now(),
  check (end_date >= start_date),
  unique (trip_id, position)
);
alter table public.date_options enable row level security;
create policy date_options_select on public.date_options for select to authenticated
  using (
    public.is_group_organizer(public.trip_group(trip_id))
    or (public.is_group_member(public.trip_group(trip_id))
        and exists (select 1 from public.trips t where t.id = trip_id and t.dates_status in ('voting', 'locked')))
  );
create policy date_options_insert on public.date_options for insert to authenticated
  with check (public.is_group_organizer(public.trip_group(trip_id)));
create policy date_options_delete on public.date_options for delete to authenticated
  using (public.is_group_organizer(public.trip_group(trip_id)));
grant select, insert, delete on public.date_options to authenticated;
grant select, insert, update, delete on public.date_options to service_role;

create function public.date_option_trip(p_option_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select trip_id from public.date_options where id = p_option_id;
$$;
revoke execute on function public.date_option_trip(uuid) from public;
grant execute on function public.date_option_trip(uuid) to authenticated, service_role;

create table public.date_votes (
  option_id uuid not null references public.date_options (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  vote text not null check (vote in ('yes', 'maybe', 'no')),
  updated_at timestamptz not null default now(),
  primary key (option_id, user_id)
);
create trigger date_votes_updated_at before update on public.date_votes
  for each row execute function public.set_updated_at();
alter table public.date_votes enable row level security;
create policy date_votes_select on public.date_votes for select to authenticated
  using (user_id = (select auth.uid()) or public.is_group_organizer(public.trip_group(public.date_option_trip(option_id))));
create policy date_votes_insert on public.date_votes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.is_group_member(public.trip_group(public.date_option_trip(option_id)))
    and exists (select 1 from public.trips t where t.id = public.date_option_trip(option_id) and t.dates_status = 'voting')
  );
create policy date_votes_update on public.date_votes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.trips t where t.id = public.date_option_trip(option_id) and t.dates_status = 'voting')
  );
create policy date_votes_delete on public.date_votes for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.date_votes to authenticated, service_role;

-- Vote totals per option, for everyone in the group (no names).
create function public.date_vote_totals(p_trip_id uuid)
returns table (option_id uuid, yes integer, maybe integer, no integer)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id,
    count(v.*) filter (where v.vote = 'yes')::int,
    count(v.*) filter (where v.vote = 'maybe')::int,
    count(v.*) filter (where v.vote = 'no')::int
  from public.date_options o
  left join public.date_votes v on v.option_id = o.id
  where o.trip_id = p_trip_id and public.is_group_member(public.trip_group(p_trip_id))
  group by o.id;
$$;
revoke execute on function public.date_vote_totals(uuid) from public;
grant execute on function public.date_vote_totals(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Suggestions (destinations, activities, date windows), each with a one-line
-- reason. Organizers manage them; members see the accepted ones.
-- ---------------------------------------------------------------------------
create table public.trip_suggestions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  kind text not null check (kind in ('destination', 'activity', 'dates')),
  title text not null check (char_length(trim(title)) between 1 and 120),
  reason text not null check (char_length(trim(reason)) between 1 and 240),
  status text not null default 'open' check (status in ('open', 'accepted', 'dismissed')),
  created_at timestamptz not null default now()
);
create index trip_suggestions_trip_idx on public.trip_suggestions (trip_id, created_at desc);
alter table public.trip_suggestions enable row level security;
create policy trip_suggestions_select on public.trip_suggestions for select to authenticated
  using (
    public.is_group_organizer(public.trip_group(trip_id))
    or (status = 'accepted' and public.is_group_member(public.trip_group(trip_id)))
  );
create policy trip_suggestions_insert on public.trip_suggestions for insert to authenticated
  with check (public.is_group_organizer(public.trip_group(trip_id)));
create policy trip_suggestions_update on public.trip_suggestions for update to authenticated
  using (public.is_group_organizer(public.trip_group(trip_id)))
  with check (public.is_group_organizer(public.trip_group(trip_id)));
create policy trip_suggestions_delete on public.trip_suggestions for delete to authenticated
  using (public.is_group_organizer(public.trip_group(trip_id)));
grant select, insert, update, delete on public.trip_suggestions to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Trip calendar feed (.ics) by token: dates and bookings without codes or
-- prices. Callable without signing in, only with the token.
-- ---------------------------------------------------------------------------
create function public.trip_feed(p_token text)
returns table (trip_id uuid, name text, destination text, start_date date, end_date date, updated_at timestamptz,
               booking_id uuid, booking_kind text, booking_name text, booking_start date, booking_end date, booking_address text,
               check_in_time time, check_out_time time)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.name, t.destination, t.start_date, t.end_date, t.updated_at,
         b.id, b.kind::text, b.name, b.start_date, b.end_date, b.address, b.check_in_time, b.check_out_time
  from public.trips t
  left join public.trip_bookings b on b.trip_id = t.id
  where char_length(p_token) = 64 and t.ics_token = p_token;
$$;
revoke execute on function public.trip_feed(text) from public;
grant execute on function public.trip_feed(text) to anon, authenticated, service_role;
