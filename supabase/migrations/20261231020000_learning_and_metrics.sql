-- PR D (docs/specs/guest-planner.md, sections 4 and 8): product metrics,
-- anonymous learning signals, the trip knowledge base, the opt-out, and the
-- fake-door counter. Everything here is counts, timings and coarse bands:
-- no messages, no names, no phone numbers. The metric tables are read only
-- with the secret key (by /admin for the PM); people reach them only through
-- the narrow security-definer functions below, which check membership.

-- The opt-out: "Don't use my trips to improve <app>". An organizer's trips
-- then stay out of outcomes, signals and metrics, and count in cost totals only.
alter table public.profiles add column learning_opt_out boolean not null default false;

-- An internal (test) trip is left out of every metric. Trips are real by
-- default; the PM's switch on /admin overrides the automatic rule (a name
-- with the word "test", or an admin alone on the trip after 7 days).
create table public.trip_flags (
  trip_id uuid primary key references public.trips (id) on delete cascade,
  internal boolean not null,
  set_at timestamptz not null default now()
);
alter table public.trip_flags enable row level security;
grant all on public.trip_flags to service_role;

-- Funnel moments that no other table timestamps.
create table public.trip_milestones (
  trip_id uuid not null references public.trips (id) on delete cascade,
  step text not null check (step in ('guest_claimed', 'dates_locked')),
  at timestamptz not null default now(),
  primary key (trip_id, step)
);
alter table public.trip_milestones enable row level security;
grant all on public.trip_milestones to service_role;

-- Trips whose dates are already locked keep their last change as the lock time.
insert into public.trip_milestones (trip_id, step, at)
select id, 'dates_locked', updated_at from public.trips where dates_status = 'locked'
on conflict do nothing;

/** True when a trip stays out of learning: its organizer opted out, or the PM marked it internal. */
create function public.trip_excluded_from_learning(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.learning_opt_out from public.trips t join public.profiles p on p.user_id = t.created_by where t.id = p_trip_id), true)
      -- The PM's switch wins; otherwise a name with the word "test" is internal.
      or coalesce(
           (select f.internal from public.trip_flags f where f.trip_id = p_trip_id),
           (select t.name ~* '\mtest(s|ing)?\M' from public.trips t where t.id = p_trip_id),
           false
         );
$$;
revoke execute on function public.trip_excluded_from_learning(uuid) from public, anon, authenticated;
grant execute on function public.trip_excluded_from_learning(uuid) to service_role;

/** A coarse trip type, with nothing that identifies the group: group size band and domestic or abroad. */
create function public.trip_type_of(p_trip_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when n < 6 then 'under 6'
           when n <= 15 then '6 to 15'
           else '16+'
         end || ', ' || case when t.international then 'abroad' else 'domestic' end
  from public.trips t,
       lateral (select count(*) as n from public.group_members m where m.group_id = t.group_id) c
  where t.id = p_trip_id;
$$;
revoke execute on function public.trip_type_of(uuid) from public, anon, authenticated;
grant execute on function public.trip_type_of(uuid) to service_role;

/** Records a funnel moment once. Members only. */
create function public.record_milestone(p_trip_id uuid, p_step text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_trip_group_member(p_trip_id, auth.uid()) then
    raise exception 'not a member' using errcode = '42501';
  end if;
  insert into public.trip_milestones (trip_id, step) values (p_trip_id, p_step) on conflict do nothing;
end;
$$;
revoke execute on function public.record_milestone(uuid, text) from public, anon;
grant execute on function public.record_milestone(uuid, text) to authenticated, service_role;

-- Learning signals: monthly totals by trip type, with no group, person or trip IDs.
create table public.learning_signals (
  month date not null,
  trip_type text not null check (char_length(trip_type) <= 40),
  signal text not null check (signal ~ '^[a-z_]{1,40}(:[a-z0-9 _.,''&-]{1,80}){0,2}$'),
  count integer not null default 0 check (count >= 0),
  primary key (month, trip_type, signal)
);
alter table public.learning_signals enable row level security;
grant all on public.learning_signals to service_role;

/** Adds one to a signal for a trip the caller belongs to, unless the trip stays out of learning. */
create function public.bump_learning_signal(p_trip_id uuid, p_signal text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_trip_group_member(p_trip_id, auth.uid()) then
    raise exception 'not a member' using errcode = '42501';
  end if;
  if public.trip_excluded_from_learning(p_trip_id) then
    return;
  end if;
  insert into public.learning_signals (month, trip_type, signal, count)
  values (date_trunc('month', now())::date, public.trip_type_of(p_trip_id), lower(left(p_signal, 160)), 1)
  on conflict (month, trip_type, signal) do update set count = public.learning_signals.count + 1;
end;
$$;
revoke execute on function public.bump_learning_signal(uuid, text) from public, anon;
grant execute on function public.bump_learning_signal(uuid, text) to authenticated, service_role;

-- The trip knowledge base: one anonymous outcome per trip that locks a
-- destination and dates. The link from a trip to its outcome is kept apart
-- and readable by nobody but the secret key, so "Would you go again?" can
-- add to the right outcome without the outcome naming a trip.
create table public.trip_outcomes (
  id uuid primary key default gen_random_uuid(),
  trip_type text not null,
  group_size_band text not null check (group_size_band in ('under 6', '6 to 15', '16+')),
  origin_regions text[] not null default '{}',
  destination text not null check (char_length(destination) between 1 and 80),
  season text not null check (season in ('winter', 'spring', 'summer', 'fall')),
  cost_band text check (cost_band in ('under $300', '$300 to $800', '$800 to $1,500', 'over $1,500')),
  lodging_type text check (lodging_type in ('cabin', 'house', 'hotel', 'resort', 'condo', 'hostel', 'camping', 'other')),
  went_again_yes integer not null default 0,
  went_again_no integer not null default 0,
  month date not null default date_trunc('month', now())::date
);
alter table public.trip_outcomes enable row level security;
grant all on public.trip_outcomes to service_role;

create table public.trip_outcome_links (
  trip_id uuid primary key references public.trips (id) on delete cascade,
  outcome_id uuid not null references public.trip_outcomes (id) on delete cascade
);
alter table public.trip_outcome_links enable row level security;
grant all on public.trip_outcome_links to service_role;

-- Who has answered "Would you go again?" (never what they answered), so it's asked once.
create table public.went_again_answers (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  answered_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
alter table public.went_again_answers enable row level security;
create policy "own answers: read" on public.went_again_answers for select to authenticated using (user_id = (select auth.uid()));
grant select on public.went_again_answers to authenticated;
grant all on public.went_again_answers to service_role;

/**
 * Records the trip's anonymous outcome once its destination and dates are
 * locked. Coarse fields only; origin regions come from members' home
 * airports, passed in already mapped to regions by the app.
 */
create function public.record_trip_outcome(p_trip_id uuid, p_origin_regions text[], p_lodging_type text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  t public.trips;
  n integer;
  per_person bigint;
  oid uuid;
begin
  if not public.is_trip_group_member(p_trip_id, auth.uid()) then
    raise exception 'not a member' using errcode = '42501';
  end if;
  select * into t from public.trips where id = p_trip_id;
  if t.destination is null or t.start_date is null or public.trip_excluded_from_learning(p_trip_id) then
    return;
  end if;
  if exists (select 1 from public.trip_outcome_links where trip_id = p_trip_id) then
    return;
  end if;
  select count(*) into n from public.group_members where group_id = t.group_id;
  per_person := case when t.budget_currency = 'USD' then t.budget_per_person_minor end;
  insert into public.trip_outcomes (trip_type, group_size_band, origin_regions, destination, season, cost_band, lodging_type)
  values (
    public.trip_type_of(p_trip_id),
    case when n < 6 then 'under 6' when n <= 15 then '6 to 15' else '16+' end,
    -- Only the fixed region names, never free text a member could send.
    coalesce((select array_agg(distinct r order by r) from unnest(p_origin_regions) r
      where r in ('US West', 'US Mountain', 'US Midwest', 'US South', 'US Northeast', 'Canada', 'Mexico', 'Europe', 'Asia', 'Elsewhere')), '{}'),
    left(trim(t.destination), 80),
    case
      when extract(month from t.start_date) in (12, 1, 2) then 'winter'
      when extract(month from t.start_date) in (3, 4, 5) then 'spring'
      when extract(month from t.start_date) in (6, 7, 8) then 'summer'
      else 'fall'
    end,
    case
      when per_person is null then null
      when per_person < 30000 then 'under $300'
      when per_person < 80000 then '$300 to $800'
      when per_person < 150000 then '$800 to $1,500'
      else 'over $1,500'
    end,
    case when p_lodging_type in ('cabin', 'house', 'hotel', 'resort', 'condo', 'hostel', 'camping', 'other') then p_lodging_type end
  )
  returning id into oid;
  insert into public.trip_outcome_links (trip_id, outcome_id) values (p_trip_id, oid);
end;
$$;
revoke execute on function public.record_trip_outcome(uuid, text[], text) from public, anon;
grant execute on function public.record_trip_outcome(uuid, text[], text) to authenticated, service_role;

/** "Would you go again?": once per person, after the trip ends. Adds to the anonymous outcome. */
create function public.answer_went_again(p_trip_id uuid, p_yes boolean)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  oid uuid;
begin
  if not public.is_trip_group_member(p_trip_id, auth.uid()) then
    raise exception 'not a member' using errcode = '42501';
  end if;
  if not exists (select 1 from public.trips where id = p_trip_id and end_date < current_date) then
    raise exception 'trip has not ended' using errcode = '22023';
  end if;
  insert into public.went_again_answers (trip_id, user_id) values (p_trip_id, auth.uid()) on conflict do nothing;
  if not found then
    return false;
  end if;
  select outcome_id into oid from public.trip_outcome_links where trip_id = p_trip_id;
  if oid is not null then
    update public.trip_outcomes
      set went_again_yes = went_again_yes + case when p_yes then 1 else 0 end,
          went_again_no = went_again_no + case when p_yes then 0 else 1 end
      where id = oid;
  end if;
  return true;
end;
$$;
revoke execute on function public.answer_went_again(uuid, boolean) from public, anon;
grant execute on function public.answer_went_again(uuid, boolean) to authenticated, service_role;

/**
 * Patterns from similar past trips, only where at least 3 exist (the 3+ rule).
 * Aggregates only, so any signed-in person and the guest planner may read them.
 */
create function public.similar_trip_patterns(p_group_size_band text, p_season text)
returns table (destination text, trips integer, went_again_yes integer, went_again_no integer)
language sql
stable
security definer
set search_path = ''
as $$
  select initcap(lower(o.destination)), count(*)::integer, sum(o.went_again_yes)::integer, sum(o.went_again_no)::integer
  from public.trip_outcomes o
  where o.group_size_band = p_group_size_band and o.season = p_season
  group by lower(o.destination), initcap(lower(o.destination))
  having count(*) >= 3
  order by 2 desc, 3 desc
  limit 5;
$$;
revoke execute on function public.similar_trip_patterns(text, text) from public, anon;
grant execute on function public.similar_trip_patterns(text, text) to authenticated, service_role;

-- The fake door: clicks counted by month only.
create table public.fake_door_clicks (
  month date primary key,
  clicks integer not null default 0
);
alter table public.fake_door_clicks enable row level security;
grant all on public.fake_door_clicks to service_role;

/** Counts one click from an organizer whose trip of 6 or more has locked dates. */
create function public.count_fake_door_click(p_trip_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.trips t
    join public.group_members m on m.group_id = t.group_id and m.user_id = auth.uid() and m.role = 'organizer'
    where t.id = p_trip_id and t.dates_status = 'locked'
      and (select count(*) from public.group_members g where g.group_id = t.group_id) >= 6
  ) then
    raise exception 'not shown for this trip' using errcode = '42501';
  end if;
  insert into public.fake_door_clicks (month, clicks) values (date_trunc('month', now())::date, 1)
  on conflict (month) do update set clicks = public.fake_door_clicks.clicks + 1;
end;
$$;
revoke execute on function public.count_fake_door_click(uuid) from public, anon;
grant execute on function public.count_fake_door_click(uuid) to authenticated, service_role;

/**
 * One row per trip for /admin: counts and timings only. The app applies the
 * internal rule (it needs ADMIN_USER_IDS) and the opt-out. Secret key only.
 */
create function public.admin_trip_funnel()
returns table (
  trip_id uuid, trip_name text, organizer_id uuid, organizer_opted_out boolean, internal_flag boolean,
  created_at timestamptz, people integer, invited integer, set_up integer, fifth_set_up_at timestamptz,
  guest_claimed_at timestamptz, dates_locked_at timestamptz, first_booking_at timestamptz,
  end_date date, status text, last_activity_at timestamptz, cost_microusd bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    t.id, t.name, t.created_by, coalesce(p.learning_opt_out, false), f.internal,
    t.created_at,
    (select count(*)::integer from public.group_members m where m.group_id = t.group_id),
    greatest(
      (select count(*)::integer from public.invitees i where i.group_id = t.group_id),
      (select count(*)::integer - 1 from public.group_members m where m.group_id = t.group_id)
    ),
    -- Friends: everyone but the organizer.
    (select count(*)::integer from public.trip_members tm where tm.trip_id = t.id and tm.user_id <> t.created_by and tm.setup_done_at is not null),
    (select tm.setup_done_at from public.trip_members tm where tm.trip_id = t.id and tm.user_id <> t.created_by and tm.setup_done_at is not null order by tm.setup_done_at offset 4 limit 1),
    (select s.at from public.trip_milestones s where s.trip_id = t.id and s.step = 'guest_claimed'),
    (select s.at from public.trip_milestones s where s.trip_id = t.id and s.step = 'dates_locked'),
    (select min(b.created_at) from public.trip_bookings b where b.trip_id = t.id),
    t.end_date, t.status::text,
    greatest(
      t.updated_at,
      (select max(tm.setup_done_at) from public.trip_members tm where tm.trip_id = t.id),
      (select max(b.created_at) from public.trip_bookings b where b.trip_id = t.id)
    ),
    coalesce((select sum(r.cost_microusd) from public.agent_runs r where r.trip_id = t.id), 0)::bigint
  from public.trips t
  left join public.profiles p on p.user_id = t.created_by
  left join public.trip_flags f on f.trip_id = t.id
  order by t.created_at;
$$;
revoke execute on function public.admin_trip_funnel() from public, anon, authenticated;
grant execute on function public.admin_trip_funnel() to service_role;

-- The PM's existing test trips, marked internal now (PM, Dec 23); the cabin
-- trip is real and counts. Every flag can be switched on /admin.
insert into public.trip_flags (trip_id, internal)
select id, true from public.trips where name ~* 'paris' and name ~* '\mjan' or name ~* 'calendar' and name ~* '\mtest'
on conflict (trip_id) do update set internal = true, set_at = now();
insert into public.trip_flags (trip_id, internal)
select id, false from public.trips where name ~* '\mcabin' and name !~* '\mtest'
on conflict (trip_id) do update set internal = false, set_at = now();

-- "Would you go again?" can be texted once, after the trip, to people with a 1:1 thread.
alter table public.reminders_sent drop constraint reminders_sent_kind_check;
alter table public.reminders_sent add constraint reminders_sent_kind_check
  check (kind in ('vote', 'flight', 'pay', 'passport', 'paid_check', 'went_again'));

/** True when the caller should be asked "Would you go again?" for this trip: it ended, it has an outcome, and they haven't answered. */
create function public.went_again_pending(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_trip_group_member(p_trip_id, auth.uid())
     and exists (select 1 from public.trips t where t.id = p_trip_id and t.end_date < current_date)
     and exists (select 1 from public.trip_outcome_links l where l.trip_id = p_trip_id)
     and not exists (select 1 from public.went_again_answers a where a.trip_id = p_trip_id and a.user_id = auth.uid());
$$;
revoke execute on function public.went_again_pending(uuid) from public, anon;
grant execute on function public.went_again_pending(uuid) to authenticated, service_role;
