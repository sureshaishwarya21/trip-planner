-- AI cost per trip and per organizer (docs/specs/guest-planner.md, section 6).
-- agent_runs holds tokens, model and cost only, never message text. Each row
-- is tied to its trip and the trip's organizer, so we know what a trip costs
-- if pricing is ever added. Server-only, like the rest of agent_runs.

alter table public.agent_runs add column trip_id uuid references public.trips (id) on delete set null;
alter table public.agent_runs add column organizer_id uuid references auth.users (id) on delete set null;
create index agent_runs_trip_idx on public.agent_runs (trip_id, created_at);
create index agent_runs_organizer_idx on public.agent_runs (organizer_id, created_at);

-- Fills trip and organizer from the group whenever a row gets a group: on
-- insert, and when a guest's rows are tied to their new trip after sign-in.
create function public.agent_runs_attribute()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.group_id is not null then
    if new.trip_id is null or (tg_op = 'UPDATE' and new.group_id is distinct from old.group_id) then
      new.trip_id := (select t.id from public.trips t where t.group_id = new.group_id order by t.created_at desc limit 1);
    end if;
    if new.organizer_id is null or (tg_op = 'UPDATE' and new.group_id is distinct from old.group_id) then
      new.organizer_id := (
        select m.user_id from public.group_members m
        where m.group_id = new.group_id and m.role = 'organizer'
        order by m.joined_at asc limit 1
      );
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.agent_runs_attribute() from public, anon, authenticated;

create trigger agent_runs_attribute
before insert or update of group_id on public.agent_runs
for each row execute function public.agent_runs_attribute();

-- Earlier rows: tie them the same way.
update public.agent_runs r set group_id = r.group_id where r.group_id is not null;

-- Replies per person per day, for the one daily cap signed-in people have
-- (200 a day). Counts replies, not model calls.
create table public.agent_reply_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default ((now() at time zone 'utc')::date),
  replies integer not null default 0 check (replies >= 0),
  primary key (user_id, day)
);
alter table public.agent_reply_days enable row level security;
revoke all on public.agent_reply_days from anon, authenticated;
grant select, insert, update, delete on public.agent_reply_days to service_role;

-- Counts one reply for today. False once the person is at p_max.
create function public.agent_take_reply(p_user uuid, p_max integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.agent_reply_days (user_id, day, replies)
  values (p_user, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set replies = public.agent_reply_days.replies + 1
  where public.agent_reply_days.replies < p_max
  returning replies into v_count;
  return v_count is not null;
end;
$$;
revoke all on function public.agent_take_reply(uuid, integer) from public, anon, authenticated;
grant execute on function public.agent_take_reply(uuid, integer) to service_role;

-- The admin view: cost per trip, all time and this month, with the group size.
create function public.admin_trip_costs()
returns table (
  trip_id uuid, trip_name text, group_id uuid, organizer_id uuid, organizer_name text,
  people integer, month_microusd bigint, total_microusd bigint, guest_microusd bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    t.id, t.name, t.group_id, r.organizer_id,
    coalesce(nullif(trim(p.display_name), ''), 'No name yet'),
    (select count(*)::integer from public.group_members m where m.group_id = t.group_id),
    coalesce(sum(r.cost_microusd) filter (where r.created_at >= date_trunc('month', now())), 0)::bigint,
    coalesce(sum(r.cost_microusd), 0)::bigint,
    coalesce(sum(r.cost_microusd) filter (where r.guest), 0)::bigint
  from public.agent_runs r
  join public.trips t on t.id = r.trip_id
  left join public.profiles p on p.user_id = r.organizer_id
  group by t.id, t.name, t.group_id, r.organizer_id, p.display_name
  order by 8 desc;
$$;

create function public.admin_organizer_costs()
returns table (organizer_id uuid, organizer_name text, trips integer, month_microusd bigint, total_microusd bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.organizer_id,
    coalesce(nullif(trim(p.display_name), ''), 'No name yet'),
    count(distinct r.trip_id)::integer,
    coalesce(sum(r.cost_microusd) filter (where r.created_at >= date_trunc('month', now())), 0)::bigint,
    coalesce(sum(r.cost_microusd), 0)::bigint
  from public.agent_runs r
  left join public.profiles p on p.user_id = r.organizer_id
  where r.organizer_id is not null
  group by r.organizer_id, p.display_name
  order by 5 desc;
$$;

-- This month's totals: everything, guests (still unclaimed or not), and by kind.
create function public.admin_month_totals()
returns table (all_microusd bigint, guest_microusd bigint, calls integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(sum(cost_microusd), 0)::bigint,
    coalesce(sum(cost_microusd) filter (where guest), 0)::bigint,
    count(*)::integer
  from public.agent_runs
  where created_at >= date_trunc('month', now());
$$;

revoke all on function public.admin_trip_costs() from public, anon, authenticated;
revoke all on function public.admin_organizer_costs() from public, anon, authenticated;
revoke all on function public.admin_month_totals() from public, anon, authenticated;
grant execute on function public.admin_trip_costs() to service_role;
grant execute on function public.admin_organizer_costs() to service_role;
grant execute on function public.admin_month_totals() to service_role;
