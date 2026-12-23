-- Preference memory (docs/specs/guest-planner.md, PR C): how someone likes to
-- sleep on a trip joins dietary needs, home airports and activities on the
-- profile, so the next trip can reuse it. Same visibility as those fields
-- (the person and their groups), under the profiles table's existing RLS.
alter table public.profiles
  add column rooming text check (rooming in ('share', 'own', 'partner', 'couch'));
