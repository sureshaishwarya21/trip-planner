-- Text-first setup (PM design boards, Dec 22): every answer given by text
-- saves to the profile as it's given, and the web page is optional.

-- An empty dietary list can mean "none" or "not asked yet"; this tells them apart.
alter table public.profiles add column dietary_set boolean not null default false;
update public.profiles set dietary_set = true where completed_at is not null;

-- When the person finished setting up for this trip, by text or on the web.
alter table public.trip_members add column setup_done_at timestamptz;
update public.trip_members set setup_done_at = now() where paying_for is not null;

-- Free-text trip questions (like "Any must-dos or dealbreakers?"): no options.
alter table public.trip_questions drop constraint trip_questions_kind_check;
alter table public.trip_questions drop constraint trip_questions_options_check;
alter table public.trip_questions add constraint trip_questions_kind_check check (kind in ('multi', 'single', 'text'));
alter table public.trip_questions add constraint trip_questions_options_check check (
  cardinality(options) <= 12
  and public.valid_tags(options)
  and (case when kind = 'text' then cardinality(options) = 0 else cardinality(options) >= 2 end)
);
