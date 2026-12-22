-- Landing page waitlist (docs/specs/landing-preview.md).
--
-- People who tried the scripted preview can leave a US mobile number to be
-- texted when the app is ready. Only the number and the consent record are
-- kept; nothing typed in the preview reaches the server. The server route is
-- the only writer: no client role can read, insert, update or delete.
--
-- Retention (PM, Dec 22): numbers are kept until launch; after the one launch
-- text, anyone who hasn't replied within 30 days is deleted; every signup is
-- hard-deleted 12 months after it was made. waitlist_purge() applies both and
-- runs daily from /api/keep-alive.

create table public.waitlist_signups (
  id uuid primary key default gen_random_uuid(),
  phone_e164 text not null unique check (phone_e164 ~ '^\+1[2-9][0-9]{2}[2-9][0-9]{6}$'),
  consented_at timestamptz not null default now(),
  consent_text text not null check (length(consent_text) between 1 and 500),
  consent_version text not null check (consent_version ~ '^[0-9A-Za-z._-]{1,40}$'),
  source text not null default 'landing_preview' check (source = 'landing_preview'),
  created_at timestamptz not null default now(),
  -- Set when the launch text goes out, and when the person replies to it.
  launch_texted_at timestamptz,
  launch_replied_at timestamptz
);

-- Per-IP attempt log for the rate limit: a salted hash of the IP, never the IP.
create table public.waitlist_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  attempted_at timestamptz not null default now()
);
create index waitlist_attempts_ip_time on public.waitlist_attempts (ip_hash, attempted_at);

alter table public.waitlist_signups enable row level security;
alter table public.waitlist_attempts enable row level security;
-- No policies: anon and authenticated get nothing. Only the service role
-- (the server route and the daily job) touches these tables.
revoke all on public.waitlist_signups from anon, authenticated;
revoke all on public.waitlist_attempts from anon, authenticated;
grant select, insert, update, delete on public.waitlist_signups to service_role;
grant select, insert, delete on public.waitlist_attempts to service_role;

-- Records one attempt for this IP hash and says whether it's within the limit
-- (p_max attempts in the last hour, this one included). Old attempts older
-- than 24 hours are purged on the way.
create function public.waitlist_check_rate(p_ip_hash text, p_max integer default 5)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  recent integer;
begin
  delete from public.waitlist_attempts where attempted_at < now() - interval '24 hours';
  insert into public.waitlist_attempts (ip_hash) values (p_ip_hash);
  select count(*) into recent from public.waitlist_attempts
    where ip_hash = p_ip_hash and attempted_at > now() - interval '1 hour';
  return recent <= p_max;
end;
$$;

-- Adds a number. A number already on the list is left as it is and the call
-- still succeeds, so the caller can't tell the two apart.
create function public.waitlist_add(p_phone text, p_consent_text text, p_consent_version text)
returns void
language sql
set search_path = ''
as $$
  insert into public.waitlist_signups (phone_e164, consent_text, consent_version)
  values (p_phone, p_consent_text, p_consent_version)
  on conflict (phone_e164) do nothing;
$$;

-- The two retention rules plus the 24-hour attempt purge. Returns how many
-- signups were deleted.
create function public.waitlist_purge()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  n integer;
begin
  delete from public.waitlist_attempts where attempted_at < now() - interval '24 hours';
  delete from public.waitlist_signups
    where created_at < now() - interval '12 months'
       or (launch_texted_at is not null and launch_replied_at is null and launch_texted_at < now() - interval '30 days');
  get diagnostics n = row_count;
  return n;
end;
$$;

-- For the PM to delete a number by hand, from the Supabase SQL editor:
--   select public.waitlist_delete('212 555 0123');
-- Accepts 10 digits, or 11 starting with 1, in any format. Returns how many
-- rows were deleted (0 or 1).
create function public.waitlist_delete(p_phone text)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  digits text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  n integer;
begin
  if length(digits) = 10 then
    digits := '1' || digits;
  end if;
  if length(digits) <> 11 or left(digits, 1) <> '1' then
    raise exception 'Give a US number: 10 digits, like 212 555 0123';
  end if;
  delete from public.waitlist_signups where phone_e164 = '+' || digits;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.waitlist_check_rate(text, integer) from public, anon, authenticated;
revoke all on function public.waitlist_add(text, text, text) from public, anon, authenticated;
revoke all on function public.waitlist_purge() from public, anon, authenticated;
revoke all on function public.waitlist_delete(text) from public, anon, authenticated;
grant execute on function public.waitlist_check_rate(text, integer) to service_role;
grant execute on function public.waitlist_add(text, text, text) to service_role;
grant execute on function public.waitlist_purge() to service_role;
grant execute on function public.waitlist_delete(text) to service_role;
