-- Wave 4: money and logistics.
--
-- Cost ledger (expenses split into shares, people covering others, organizer
-- sponsorship, payments recorded as paid), pay handles for prefilled
-- Venmo, Cash App and PayPal.me links, Splitwise links (server only),
-- more booking kinds and fields for imports, deadlines and reminders, and
-- the itinerary. Money is integer minor units with a currency code. No
-- money moves through the app.

-- ---------------------------------------------------------------------------
-- Pay handles: usernames only, never account or card numbers
-- ---------------------------------------------------------------------------
create table public.pay_handles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  venmo text check (venmo ~ '^[A-Za-z0-9_-]{5,30}$'),
  cashapp text check (cashapp ~ '^[A-Za-z][A-Za-z0-9_]{0,19}$'),
  paypal text check (paypal ~ '^[A-Za-z0-9]{1,20}$'),
  updated_at timestamptz not null default now()
);
create trigger pay_handles_updated_at before update on public.pay_handles
  for each row execute function public.set_updated_at();
alter table public.pay_handles enable row level security;
-- People in a group with you can see your handles so they can pay you.
create policy pay_handles_select on public.pay_handles for select to authenticated
  using (user_id = (select auth.uid()) or public.shares_group_with(user_id));
create policy pay_handles_insert on public.pay_handles for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy pay_handles_update on public.pay_handles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy pay_handles_delete on public.pay_handles for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.pay_handles to authenticated;
grant all on public.pay_handles to service_role;

-- A user is in the trip's group.
create function public.is_trip_group_member(p_trip_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trips t
    join public.group_members m on m.group_id = t.group_id
    where t.id = p_trip_id and m.user_id = p_user_id
  );
$$;
revoke execute on function public.is_trip_group_member(uuid, uuid) from public, anon;
grant execute on function public.is_trip_group_member(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Expenses and shares
-- ---------------------------------------------------------------------------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  description text not null check (char_length(description) between 1 and 120),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  paid_by uuid not null references auth.users (id) on delete cascade,
  booking_id uuid references public.trip_bookings (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  -- Set by the server after a push to Splitwise.
  splitwise_expense_id bigint
);
create index expenses_trip_idx on public.expenses (trip_id);
alter table public.expenses enable row level security;
create policy expenses_select on public.expenses for select to authenticated
  using (public.is_group_member(public.trip_group(trip_id)));
create policy expenses_delete on public.expenses for delete to authenticated
  using (created_by = (select auth.uid()) or public.is_group_organizer(public.trip_group(trip_id)));
-- Inserts go through add_expense so shares land in the same transaction.
grant select, delete on public.expenses to authenticated;
grant all on public.expenses to service_role;

create table public.expense_shares (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  share_minor bigint not null check (share_minor >= 0),
  primary key (expense_id, user_id)
);
create index expense_shares_user_idx on public.expense_shares (user_id);
alter table public.expense_shares enable row level security;
create policy expense_shares_select on public.expense_shares for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_group_member(public.trip_group(e.trip_id))));
grant select on public.expense_shares to authenticated;
grant all on public.expense_shares to service_role;

-- Adds an expense and its shares. Any member can add one they paid;
-- organizers can add one paid by any member. Shares must add up to the
-- amount and every person must be in the trip's group.
create function public.add_expense(
  p_trip_id uuid,
  p_description text,
  p_amount_minor bigint,
  p_currency text,
  p_paid_by uuid,
  p_shares jsonb,
  p_booking_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid := public.trip_group(p_trip_id);
  v_id uuid;
  v_sum bigint;
  v_bad int;
begin
  if v_group is null or not public.is_group_member(v_group) then
    raise exception 'Not in this trip' using errcode = '42501';
  end if;
  if p_paid_by <> (select auth.uid()) and not public.is_group_organizer(v_group) then
    raise exception 'Only organizers can add costs someone else paid' using errcode = '42501';
  end if;
  if not public.is_trip_group_member(p_trip_id, p_paid_by) then
    raise exception 'The payer is not in this group' using errcode = '23514';
  end if;
  if jsonb_typeof(p_shares) <> 'array' or jsonb_array_length(p_shares) = 0 or jsonb_array_length(p_shares) > 200 then
    raise exception 'Pick who this cost is split between' using errcode = '23514';
  end if;
  select coalesce(sum((s->>'share_minor')::bigint), 0),
         count(*) filter (where not public.is_trip_group_member(p_trip_id, (s->>'user_id')::uuid) or (s->>'share_minor')::bigint < 0)
    into v_sum, v_bad
  from jsonb_array_elements(p_shares) s;
  if v_bad > 0 then
    raise exception 'Everyone in the split must be in the group' using errcode = '23514';
  end if;
  if v_sum <> p_amount_minor then
    raise exception 'The shares must add up to the total' using errcode = '23514';
  end if;
  if p_booking_id is not null and public.booking_group(p_booking_id) is distinct from v_group then
    raise exception 'That booking is not in this trip' using errcode = '23514';
  end if;

  insert into public.expenses (trip_id, description, amount_minor, currency, paid_by, booking_id, created_by)
  values (p_trip_id, trim(p_description), p_amount_minor, p_currency, p_paid_by, p_booking_id, (select auth.uid()))
  returning id into v_id;
  insert into public.expense_shares (expense_id, user_id, share_minor)
  select v_id, (s->>'user_id')::uuid, (s->>'share_minor')::bigint
  from jsonb_array_elements(p_shares) s;
  return v_id;
end;
$$;
revoke execute on function public.add_expense(uuid, text, bigint, text, uuid, jsonb, uuid) from public, anon;
grant execute on function public.add_expense(uuid, text, bigint, text, uuid, jsonb, uuid) to authenticated, service_role;

-- "I'm paying for my partner": the payer takes on the covered person's shares.
create table public.trip_covers (
  trip_id uuid not null references public.trips (id) on delete cascade,
  covered_id uuid not null references auth.users (id) on delete cascade,
  payer_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (trip_id, covered_id),
  check (covered_id <> payer_id)
);
alter table public.trip_covers enable row level security;
create policy trip_covers_select on public.trip_covers for select to authenticated
  using (public.is_group_member(public.trip_group(trip_id)));
create policy trip_covers_insert on public.trip_covers for insert to authenticated
  with check (
    (payer_id = (select auth.uid()) or public.is_group_organizer(public.trip_group(trip_id)))
    and public.is_trip_group_member(trip_id, payer_id)
    and public.is_trip_group_member(trip_id, covered_id)
  );
create policy trip_covers_delete on public.trip_covers for delete to authenticated
  using (payer_id = (select auth.uid()) or covered_id = (select auth.uid()) or public.is_group_organizer(public.trip_group(trip_id)));
grant select, insert, delete on public.trip_covers to authenticated;
grant all on public.trip_covers to service_role;

-- "I'm covering $500": only the sponsor can pledge their own money.
create table public.trip_sponsorships (
  trip_id uuid not null references public.trips (id) on delete cascade,
  sponsor_id uuid not null references auth.users (id) on delete cascade,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  splitwise_expense_id bigint,
  primary key (trip_id, sponsor_id)
);
alter table public.trip_sponsorships enable row level security;
create policy trip_sponsorships_select on public.trip_sponsorships for select to authenticated
  using (public.is_group_member(public.trip_group(trip_id)));
create policy trip_sponsorships_insert on public.trip_sponsorships for insert to authenticated
  with check (sponsor_id = (select auth.uid()) and public.is_group_member(public.trip_group(trip_id)));
create policy trip_sponsorships_delete on public.trip_sponsorships for delete to authenticated
  using (sponsor_id = (select auth.uid()) or public.is_group_organizer(public.trip_group(trip_id)));
grant select, insert, delete on public.trip_sponsorships to authenticated;
grant all on public.trip_sponsorships to service_role;

-- A payment someone made outside the app, marked paid by the payer (after
-- "did you pay?"), the person paid, or an organizer.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  from_user uuid not null references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  method text not null default 'other' check (method in ('venmo', 'cashapp', 'paypal', 'cash', 'other')),
  marked_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  splitwise_expense_id bigint,
  check (from_user <> to_user)
);
create index payments_trip_idx on public.payments (trip_id);
alter table public.payments enable row level security;
create policy payments_select on public.payments for select to authenticated
  using (public.is_group_member(public.trip_group(trip_id)));
create policy payments_insert on public.payments for insert to authenticated
  with check (
    marked_by = (select auth.uid())
    and ((select auth.uid()) in (from_user, to_user) or public.is_group_organizer(public.trip_group(trip_id)))
    and public.is_trip_group_member(trip_id, from_user)
    and public.is_trip_group_member(trip_id, to_user)
  );
create policy payments_delete on public.payments for delete to authenticated
  using (marked_by = (select auth.uid()) or to_user = (select auth.uid()) or public.is_group_organizer(public.trip_group(trip_id)));
grant select, insert, delete on public.payments to authenticated;
grant all on public.payments to service_role;

-- When someone opened a pay link, for the "did you pay?" follow-up.
create table public.pay_link_opens (
  trip_id uuid not null references public.trips (id) on delete cascade,
  from_user uuid not null references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  method text not null check (method in ('venmo', 'cashapp', 'paypal')),
  opened_at timestamptz not null default now(),
  primary key (trip_id, from_user, to_user)
);
alter table public.pay_link_opens enable row level security;
create policy pay_link_opens_own on public.pay_link_opens for all to authenticated
  using (from_user = (select auth.uid()))
  with check (from_user = (select auth.uid()) and public.is_trip_group_member(trip_id, to_user) and public.is_group_member(public.trip_group(trip_id)));
grant select, insert, update, delete on public.pay_link_opens to authenticated;
grant all on public.pay_link_opens to service_role;

-- ---------------------------------------------------------------------------
-- Splitwise: server only (tokens are sealed with the token key)
-- ---------------------------------------------------------------------------
create table public.splitwise_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token_sealed text not null,
  splitwise_user_id bigint not null,
  connected_at timestamptz not null default now()
);
alter table public.splitwise_connections enable row level security;
revoke all on public.splitwise_connections from anon, authenticated;
grant all on public.splitwise_connections to service_role;

create table public.splitwise_groups (
  trip_id uuid primary key references public.trips (id) on delete cascade,
  splitwise_group_id bigint not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.splitwise_groups enable row level security;
revoke all on public.splitwise_groups from anon, authenticated;
grant all on public.splitwise_groups to service_role;

-- ---------------------------------------------------------------------------
-- Bookings: restaurants, and times and party size for imports
-- ---------------------------------------------------------------------------
alter type public.booking_kind add value if not exists 'dining';
alter table public.trip_bookings
  add column source text check (source in ('airbnb', 'vrbo', 'booking', 'hotel', 'airline', 'resy', 'opentable', 'other')),
  add column party_size smallint check (party_size between 1 and 100),
  -- Reservation time for dining, departure and arrival for flights (local).
  add column start_time time,
  add column end_time time;

create or replace function public.confirm_import(
  p_group_id uuid,
  p_trip_name text,
  p_trip_start date,
  p_trip_end date,
  p_booking jsonb,
  p_confirmation_code text,
  p_pending_id uuid default null
)
returns table (trip_id uuid, booking_id uuid, created_trip boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip uuid;
  v_booking uuid;
  v_created boolean := false;
  v_code text := nullif(trim(coalesce(p_confirmation_code, '')), '');
begin
  if not public.is_group_organizer(p_group_id) then
    raise exception 'Only organizers can confirm bookings' using errcode = '42501';
  end if;

  select t.id into v_trip
  from public.trips t
  where t.group_id = p_group_id and t.status <> 'done'
  order by t.created_at desc
  limit 1
  for update;

  if v_trip is null then
    if p_trip_start is null or p_trip_end is null then
      raise exception 'The trip needs a start and end date' using errcode = '23514';
    end if;
    insert into public.trips (group_id, name, entry_mode, status, start_date, end_date, destination, created_by)
    values (
      p_group_id,
      coalesce(nullif(trim(p_trip_name), ''), nullif(trim(p_booking->>'name'), ''), 'Our trip'),
      'imported',
      'dates_locked',
      p_trip_start,
      p_trip_end,
      nullif(trim(p_booking->>'address'), ''),
      (select auth.uid())
    )
    returning id into v_trip;
    v_created := true;
  end if;

  insert into public.trip_bookings (
    trip_id, kind, name, address, start_date, end_date, total_cost_minor, currency,
    bedrooms, beds, max_guests, check_in_time, check_out_time, notes, created_by,
    source, party_size, start_time, end_time
  )
  values (
    v_trip,
    coalesce(p_booking->>'kind', 'lodging')::public.booking_kind,
    nullif(trim(p_booking->>'name'), ''),
    nullif(trim(p_booking->>'address'), ''),
    (p_booking->>'start_date')::date,
    (p_booking->>'end_date')::date,
    (p_booking->>'total_cost_minor')::bigint,
    nullif(p_booking->>'currency', ''),
    (p_booking->>'bedrooms')::smallint,
    (p_booking->>'beds')::smallint,
    (p_booking->>'max_guests')::smallint,
    (p_booking->>'check_in_time')::time,
    (p_booking->>'check_out_time')::time,
    nullif(trim(p_booking->>'notes'), ''),
    (select auth.uid()),
    nullif(p_booking->>'source', ''),
    (p_booking->>'party_size')::smallint,
    (p_booking->>'start_time')::time,
    (p_booking->>'end_time')::time
  )
  returning id into v_booking;

  if v_code is not null then
    insert into public.trip_booking_codes (booking_id, confirmation_code) values (v_booking, v_code);
  end if;

  if p_pending_id is not null then
    delete from public.pending_imports where id = p_pending_id and group_id = p_group_id;
  end if;

  return query select v_trip, v_booking, v_created;
end;
$$;
revoke all on function public.confirm_import(uuid, text, date, date, jsonb, text, uuid) from public, anon;
grant execute on function public.confirm_import(uuid, text, date, date, jsonb, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Deadlines and reminders
-- ---------------------------------------------------------------------------
-- trips.international (Wave 1) gates the passport reminder.
create table public.trip_deadlines (
  trip_id uuid not null references public.trips (id) on delete cascade,
  kind text not null check (kind in ('vote', 'flight', 'pay', 'passport')),
  due_date date not null,
  updated_at timestamptz not null default now(),
  primary key (trip_id, kind)
);
create trigger trip_deadlines_updated_at before update on public.trip_deadlines
  for each row execute function public.set_updated_at();
alter table public.trip_deadlines enable row level security;
create policy trip_deadlines_select on public.trip_deadlines for select to authenticated
  using (public.is_group_member(public.trip_group(trip_id)));
create policy trip_deadlines_write on public.trip_deadlines for all to authenticated
  using (public.is_group_organizer(public.trip_group(trip_id)))
  with check (public.is_group_organizer(public.trip_group(trip_id)));
grant select, insert, update, delete on public.trip_deadlines to authenticated;
grant all on public.trip_deadlines to service_role;

-- What the reminder job already sent, so nobody gets the same one twice.
-- Self-reported "I booked my flight", so flight reminders stop. Own row only (existing policy).
alter table public.trip_members add column flight_booked_at timestamptz;
-- Optional IANA time zone for quiet hours; when null, reminders use the phone's area code.
alter table public.profiles add column time_zone text check (time_zone is null or time_zone ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+){0,2}$');

create table public.reminders_sent (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('vote', 'flight', 'pay', 'passport', 'paid_check')),
  stage text not null check (stage in ('soon', 'due', 'check')),
  channel text not null check (channel in ('imessage')),
  sent_at timestamptz not null default now(),
  primary key (trip_id, user_id, kind, stage)
);
alter table public.reminders_sent enable row level security;
revoke all on public.reminders_sent from anon, authenticated;
grant all on public.reminders_sent to service_role;

-- ---------------------------------------------------------------------------
-- Itinerary
-- ---------------------------------------------------------------------------
create table public.itinerary_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  day date not null,
  start_time time,
  title text not null check (char_length(title) between 1 and 120),
  details text check (char_length(details) <= 500),
  place text check (char_length(place) <= 200),
  status text not null default 'proposed' check (status in ('proposed', 'final')),
  source text not null default 'manual' check (source in ('ai', 'manual')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index itinerary_items_trip_idx on public.itinerary_items (trip_id, day);
alter table public.itinerary_items enable row level security;
create policy itinerary_items_select on public.itinerary_items for select to authenticated
  using (public.is_group_member(public.trip_group(trip_id)));
-- Members suggest items; organizers add drafts and finalize.
create policy itinerary_items_insert on public.itinerary_items for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and public.is_group_member(public.trip_group(trip_id))
    and ((source = 'manual' and status = 'proposed') or public.is_group_organizer(public.trip_group(trip_id)))
  );
create policy itinerary_items_update on public.itinerary_items for update to authenticated
  using (public.is_group_organizer(public.trip_group(trip_id)))
  with check (public.is_group_organizer(public.trip_group(trip_id)));
create policy itinerary_items_delete on public.itinerary_items for delete to authenticated
  using (public.is_group_organizer(public.trip_group(trip_id)) or (created_by = (select auth.uid()) and status = 'proposed'));
grant select, insert, update, delete on public.itinerary_items to authenticated;
grant all on public.itinerary_items to service_role;

create function public.itinerary_item_trip(p_item_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select trip_id from public.itinerary_items where id = p_item_id;
$$;
revoke execute on function public.itinerary_item_trip(uuid) from public, anon;
grant execute on function public.itinerary_item_trip(uuid) to authenticated, service_role;

create table public.itinerary_votes (
  item_id uuid not null references public.itinerary_items (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  vote smallint not null check (vote in (-1, 1)),
  primary key (item_id, user_id)
);
alter table public.itinerary_votes enable row level security;
create policy itinerary_votes_select on public.itinerary_votes for select to authenticated
  using (public.is_group_member(public.trip_group(public.itinerary_item_trip(item_id))));
create policy itinerary_votes_write on public.itinerary_votes for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_group_member(public.trip_group(public.itinerary_item_trip(item_id))));
grant select, insert, update, delete on public.itinerary_votes to authenticated;
grant all on public.itinerary_votes to service_role;

-- ---------------------------------------------------------------------------
-- Final itinerary items in the trip's calendar feed, by the same token.
-- ---------------------------------------------------------------------------
create function public.trip_feed_itinerary(p_token text)
returns table (item_id uuid, day date, start_time time, title text, place text, details text)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.day, i.start_time, i.title, i.place, i.details
  from public.itinerary_items i
  join public.trips t on t.id = i.trip_id
  where char_length(p_token) = 64 and t.ics_token = p_token and i.status = 'final'
  order by i.day, i.start_time nulls first;
$$;
revoke execute on function public.trip_feed_itinerary(text) from public;
grant execute on function public.trip_feed_itinerary(text) to anon, authenticated, service_role;
