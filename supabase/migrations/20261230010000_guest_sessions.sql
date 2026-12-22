-- Guest mode (docs/specs/guest-planner.md): the real chat at /try with no account.
-- A guest session holds the trip draft and the agent's last message, never what
-- the guest typed, and never a phone number or email (those stay in the guest's
-- own browser, encrypted, until they sign in). Server-only: no user can read it.

create table public.guest_sessions (
  id uuid primary key default gen_random_uuid(),
  -- sha256 of the random token in the guest's cookie; the token itself is never stored.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- Salted hash of the guest's IP, for the sessions-per-day limit.
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  draft jsonb not null default '{}'::jsonb check (jsonb_typeof(draft) = 'object' and pg_column_size(draft) < 16000),
  last_agent_message text check (char_length(last_agent_message) <= 2000),
  replies integer not null default 0 check (replies >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index guest_sessions_ip_idx on public.guest_sessions (ip_hash, created_at);
create index guest_sessions_updated_idx on public.guest_sessions (updated_at);

alter table public.guest_sessions enable row level security;
revoke all on public.guest_sessions from anon, authenticated;
grant select, insert, update, delete on public.guest_sessions to service_role;

-- Guest model calls go in the cost log like everyone else's, flagged, so the
-- guest budget can be summed. On sign-in they're tied to the new trip and person.
alter table public.agent_runs add column guest boolean not null default false;
alter table public.agent_runs add column guest_session_id uuid references public.guest_sessions (id) on delete set null;
create index agent_runs_guest_month_idx on public.agent_runs (created_at) where guest;

-- Starts a session unless this IP already started p_max in the last 24 hours.
-- Returns the new session's id, or null when the limit is reached.
create function public.guest_start(p_token_hash text, p_ip_hash text, p_max integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- One IP at a time, so two quick requests can't both slip under the limit.
  perform pg_advisory_xact_lock(hashtext('guest_start:' || p_ip_hash));
  if (select count(*) from public.guest_sessions where ip_hash = p_ip_hash and created_at > now() - interval '24 hours') >= p_max then
    return null;
  end if;
  insert into public.guest_sessions (token_hash, ip_hash) values (p_token_hash, p_ip_hash) returning id into v_id;
  return v_id;
end;
$$;

-- Counts one reply against the session's limit. False once it's used up.
create function public.guest_take_reply(p_id uuid, p_max integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.guest_sessions set replies = replies + 1, updated_at = now()
  where id = p_id and replies < p_max;
  return found;
end;
$$;

-- Deletes sessions nobody has used for 24 hours. Run daily by the keep-alive job.
create function public.guest_purge()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from public.guest_sessions where updated_at < now() - interval '24 hours';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.guest_start(text, text, integer) from public, anon, authenticated;
revoke all on function public.guest_take_reply(uuid, integer) from public, anon, authenticated;
revoke all on function public.guest_purge() from public, anon, authenticated;
grant execute on function public.guest_start(text, text, integer) to service_role;
grant execute on function public.guest_take_reply(uuid, integer) to service_role;
grant execute on function public.guest_purge() to service_role;
