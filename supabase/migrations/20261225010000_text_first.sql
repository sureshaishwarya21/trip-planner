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

-- "Continue on your phone" (PM design boards, approved Dec 22): a web page
-- shows a QR that opens a text with a single-use code. The code lasts 10
-- minutes and links only a phone with no account or the phone already on
-- that account. Only the hash is stored. Server-only: no client access.
create table public.phone_link_codes (
  code_hash text primary key check (char_length(code_hash) = 64),
  user_id uuid not null references auth.users (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index phone_link_codes_user_idx on public.phone_link_codes (user_id, created_at desc);
alter table public.phone_link_codes enable row level security;
revoke all on table public.phone_link_codes from anon, authenticated;
grant all on table public.phone_link_codes to service_role;
