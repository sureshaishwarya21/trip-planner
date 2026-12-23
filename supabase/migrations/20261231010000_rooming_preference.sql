-- Preference memory (docs/specs/guest-planner.md, PR C): how someone likes to
-- sleep on a trip joins dietary needs, home airports and activities on the
-- profile, so the next trip can reuse it. Same visibility as those fields
-- (the person and their groups), under the profiles table's existing RLS.
alter table public.profiles
  add column rooming text check (rooming in ('share', 'own', 'partner', 'couch'));

-- Which trip each saved preference was last used on, and whether the person
-- has been told it was reused there ("Using your usual: own room."). Rows
-- hold only the preference's name and the trip; the value stays on the
-- profile. A person reads and writes only their own rows, for trips in
-- groups they belong to.
create table public.preference_uses (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  trip_id uuid not null references public.trips (id) on delete cascade,
  pref text not null check (pref in ('home_airports', 'dietary', 'activities', 'rooming')),
  used_at timestamptz not null default now(),
  mentioned_at timestamptz,
  primary key (user_id, trip_id, pref)
);
create index preference_uses_trip on public.preference_uses (trip_id);

alter table public.preference_uses enable row level security;

create policy "own preference uses: read" on public.preference_uses
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own preference uses: add" on public.preference_uses
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_trip_group_member(trip_id, (select auth.uid())));
create policy "own preference uses: change" on public.preference_uses
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_trip_group_member(trip_id, (select auth.uid())));
create policy "own preference uses: forget" on public.preference_uses
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.preference_uses to authenticated;
grant all on public.preference_uses to service_role;
