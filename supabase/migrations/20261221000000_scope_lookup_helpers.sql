-- trip_group and booking_group are callable by any signed-in user (policies
-- need them), and they bypass RLS. Before this, anyone holding a trip or
-- booking ID could learn which group it belongs to. Now they answer only
-- for groups the caller belongs to and return null otherwise, which every
-- policy already treats as "no access".

create or replace function public.trip_group(p_trip_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.group_id
  from public.trips t
  join public.group_members m on m.group_id = t.group_id and m.user_id = (select auth.uid())
  where t.id = p_trip_id;
$$;

create or replace function public.booking_group(p_booking_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.group_id
  from public.trip_bookings b
  join public.trips t on t.id = b.trip_id
  join public.group_members m on m.group_id = t.group_id and m.user_id = (select auth.uid())
  where b.id = p_booking_id;
$$;
