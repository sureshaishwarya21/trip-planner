-- Places to stay that the group pastes in to compare (docs/specs/guest-planner.md,
-- section 7, PM Dec 22). Only the site and the listing's id are kept, and the
-- link is rebuilt from them, so tracking or search parameters in a pasted link
-- are never stored. Nothing is fetched from the sites: no prices, no
-- availability, no scraping.

create table public.trip_listings (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  added_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  site text not null check (site in ('airbnb', 'vrbo', 'booking')),
  listing_ref text not null check (listing_ref ~ '^[A-Za-z0-9/_.-]{1,120}$'),
  created_at timestamptz not null default now(),
  unique (trip_id, site, listing_ref)
);
create index trip_listings_trip_idx on public.trip_listings (trip_id, created_at);
alter table public.trip_listings enable row level security;
create policy trip_listings_select on public.trip_listings for select to authenticated
  using (public.is_group_member(public.trip_group(trip_id)));
create policy trip_listings_insert on public.trip_listings for insert to authenticated
  with check (added_by = (select auth.uid()) and public.is_group_member(public.trip_group(trip_id)));
create policy trip_listings_delete on public.trip_listings for delete to authenticated
  using (added_by = (select auth.uid()) or public.is_group_organizer(public.trip_group(trip_id)));
grant select, insert, delete on public.trip_listings to authenticated;
grant select, insert, update, delete on public.trip_listings to service_role;

create function public.listing_trip(p_listing_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select trip_id from public.trip_listings where id = p_listing_id;
$$;
revoke execute on function public.listing_trip(uuid) from public;
grant execute on function public.listing_trip(uuid) to authenticated, service_role;

-- One pick per person per trip; picking another listing moves it.
create table public.trip_listing_votes (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  listing_id uuid not null references public.trip_listings (id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create trigger trip_listing_votes_updated_at before update on public.trip_listing_votes
  for each row execute function public.set_updated_at();
alter table public.trip_listing_votes enable row level security;
create policy trip_listing_votes_select on public.trip_listing_votes for select to authenticated
  using (user_id = (select auth.uid()));
create policy trip_listing_votes_insert on public.trip_listing_votes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.listing_trip(listing_id) = trip_id
    and public.is_group_member(public.trip_group(trip_id))
  );
create policy trip_listing_votes_update on public.trip_listing_votes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.listing_trip(listing_id) = trip_id);
create policy trip_listing_votes_delete on public.trip_listing_votes for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.trip_listing_votes to authenticated, service_role;

-- Pick counts per listing, for everyone in the group (no names).
create function public.listing_vote_totals(p_trip_id uuid)
returns table (listing_id uuid, votes integer)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, count(v.*)::int
  from public.trip_listings l
  left join public.trip_listing_votes v on v.listing_id = l.id
  where l.trip_id = p_trip_id and public.is_group_member(public.trip_group(p_trip_id))
  group by l.id;
$$;
revoke execute on function public.listing_vote_totals(uuid) from public;
grant execute on function public.listing_vote_totals(uuid) to authenticated, service_role;
