-- A trip's planning details as structured fields (docs/specs/guest-planner.md,
-- section 7): candidate destinations, season, group size, origin cities, vibe,
-- must-dos and lodging. Any trip question starts a draft trip, and these are
-- what the planner pulls out of it. Never phone numbers or emails (the app
-- refuses them before saving). Readable and writable under the trips table's
-- existing policies: members read, organizers change.
alter table public.trips add column plan jsonb not null default '{}'::jsonb
  check (jsonb_typeof(plan) = 'object' and pg_column_size(plan) < 8000);
