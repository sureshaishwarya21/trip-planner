-- Saves a confirmed booking in one transaction. The first booking for a group
-- with no active trip creates the trip (imported, dates locked) and requires
-- its dates. Later bookings append to the active trip and never change its
-- dates. Organizers only. Raw pasted text never reaches the database; only
-- these confirmed fields do.
create function public.confirm_import(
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
    bedrooms, beds, max_guests, check_in_time, check_out_time, notes, created_by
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
    (select auth.uid())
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
grant execute on function public.confirm_import(uuid, text, date, date, jsonb, text, uuid) to authenticated;
