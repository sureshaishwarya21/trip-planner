-- Wave 3: flights and fairness, maps, weather.
--
-- Flights: each person going has flight options, entered by hand (by them or
-- an organizer) or from a search adapter (server only). Organizers see every
-- option and run the group objective; each person sees only their own
-- options and the pick the organizer shared with them. No booking happens in
-- the app.
--
-- Maps and weather results are cached per trip on the server, and a daily
-- counter keeps the maps provider under its free-plan limit.

-- ---------------------------------------------------------------------------
-- Trip-level flight settings and the geocoded destination
-- ---------------------------------------------------------------------------
alter table public.trips
  add column destination_airport text check (destination_airport ~ '^[A-Z]{3}$'),
  add column flight_currency text not null default 'USD' check (flight_currency ~ '^[A-Z]{3}$'),
  -- Organizer sliders, 0 to 100: cheapest overall, land together, fair to everyone.
  add column flight_weight_cost smallint not null default 70 check (flight_weight_cost between 0 and 100),
  add column flight_weight_together smallint not null default 40 check (flight_weight_together between 0 and 100),
  add column flight_weight_fair smallint not null default 40 check (flight_weight_fair between 0 and 100),
  add column flight_picks_shared_at timestamptz,
  add column destination_lat double precision check (destination_lat between -90 and 90),
  add column destination_lon double precision check (destination_lon between -180 and 180),
  add column destination_label text check (char_length(destination_label) <= 200);

-- ---------------------------------------------------------------------------
-- Flight options
-- ---------------------------------------------------------------------------
create table public.flight_options (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  -- The traveler this option is for.
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null default 'manual' check (source in ('manual', 'search')),
  airline text not null check (char_length(trim(airline)) between 1 and 60),
  flight_numbers text check (char_length(flight_numbers) <= 60),
  origin text not null check (origin ~ '^[A-Z]{3}$'),
  destination text not null check (destination ~ '^[A-Z]{3}$'),
  -- Local wall-clock times: departure at the origin, arrival at the destination.
  -- Everyone lands in the same place, so arrival spread compares like with like.
  depart_local timestamp not null,
  arrive_local timestamp not null,
  stops smallint not null default 0 check (stops between 0 and 4),
  price_minor integer not null check (price_minor between 0 and 100000000),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  booking_url text check (booking_url ~ '^https://' and char_length(booking_url) <= 2000),
  added_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index flight_options_trip_idx on public.flight_options (trip_id, user_id);
alter table public.flight_options enable row level security;

-- Own options, or everyone's for organizers.
create policy flight_options_select on public.flight_options for select to authenticated
  using (user_id = auth.uid() or public.is_group_organizer(public.trip_group(trip_id)));
-- Hand-entered only from clients: for yourself (if you're in the group), or for anyone in the group if you organize it.
create policy flight_options_insert on public.flight_options for insert to authenticated
  with check (
    source = 'manual'
    and added_by = auth.uid()
    and public.is_group_member(public.trip_group(trip_id))
    and (
      user_id = auth.uid()
      or (
        public.is_group_organizer(public.trip_group(trip_id))
        and exists (select 1 from public.group_members m where m.group_id = public.trip_group(trip_id) and m.user_id = flight_options.user_id)
      )
    )
  );
create policy flight_options_delete on public.flight_options for delete to authenticated
  using (user_id = auth.uid() or public.is_group_organizer(public.trip_group(trip_id)));
grant select, insert, delete on public.flight_options to authenticated;
grant select, insert, update, delete on public.flight_options to service_role;

-- ---------------------------------------------------------------------------
-- Shared picks: one recommended option per person, written by organizers
-- ---------------------------------------------------------------------------
create table public.flight_picks (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  option_id uuid not null references public.flight_options (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
alter table public.flight_picks enable row level security;
create policy flight_picks_select on public.flight_picks for select to authenticated
  using (user_id = auth.uid() or public.is_group_organizer(public.trip_group(trip_id)));
create policy flight_picks_insert on public.flight_picks for insert to authenticated
  with check (
    public.is_group_organizer(public.trip_group(trip_id))
    and exists (select 1 from public.flight_options o where o.id = option_id and o.trip_id = flight_picks.trip_id and o.user_id = flight_picks.user_id)
  );
create policy flight_picks_delete on public.flight_picks for delete to authenticated
  using (public.is_group_organizer(public.trip_group(trip_id)));
grant select, insert, delete on public.flight_picks to authenticated;
grant select, insert, update, delete on public.flight_picks to service_role;

-- ---------------------------------------------------------------------------
-- Maps and weather: server-side cache per trip, and a daily request counter
-- ---------------------------------------------------------------------------
create table public.trip_cache (
  trip_id uuid not null references public.trips (id) on delete cascade,
  kind text not null check (kind in ('geocode', 'places', 'drive', 'weather')),
  key text not null check (char_length(key) <= 300),
  payload jsonb not null,
  fetched_at timestamptz not null default now(),
  primary key (trip_id, kind, key)
);
alter table public.trip_cache enable row level security;
revoke all on table public.trip_cache from anon, authenticated;
grant all on table public.trip_cache to service_role;

create table public.provider_usage (
  provider text not null check (char_length(provider) <= 40),
  day date not null,
  count integer not null default 0,
  primary key (provider, day)
);
alter table public.provider_usage enable row level security;
revoke all on table public.provider_usage from anon, authenticated;
grant all on table public.provider_usage to service_role;

-- Counts one request against today's limit (UTC). False once the limit is reached.
create function public.take_provider_quota(p_provider text, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v integer;
begin
  insert into public.provider_usage (provider, day, count)
  values (p_provider, (now() at time zone 'utc')::date, 1)
  on conflict (provider, day) do update set count = public.provider_usage.count + 1
  where public.provider_usage.count < p_limit
  returning count into v;
  return v is not null;
end;
$$;
revoke execute on function public.take_provider_quota(text, integer) from public, anon, authenticated;
grant execute on function public.take_provider_quota(text, integer) to service_role;
