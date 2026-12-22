-- Hosted Supabase projects created now don't grant table access to the API
-- roles by default; older ones (and the local stack) did. This schema relied
-- on that default, so on staging every query failed with "permission denied".
-- From here on, access is granted explicitly, table by table, and the local
-- stack is made to behave like hosted, so a missing grant fails in tests.
-- Row-level security still decides which rows anyone sees.

-- New tables, sequences and functions get no access unless a migration grants it.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated, service_role;

-- Start every existing table from nothing.
revoke all on all tables in schema public from anon, authenticated, service_role;

-- The server's own key (admin client) reads and writes every table.
grant select, insert, update, delete on all tables in schema public to service_role;

-- Signed-in people reach these through row-level security.
grant select, insert, update, delete on
  public.profiles,
  public.profile_details,
  public.profile_private,
  public.loyalty_accounts,
  public.cards_held,
  public.groups,
  public.group_invites,
  public.group_members,
  public.group_removals,
  public.trips,
  public.trip_members,
  public.trip_bookings,
  public.trip_booking_codes,
  public.pending_imports,
  public.invitees,
  public.profile_drafts,
  public.agent_threads
to authenticated;

-- Server-only, no client access at all: channel_identities, group_channels,
-- link_tokens, agent_runs, messaging_opt_outs, channel_messages_seen.
-- Signed-out visitors (anon) get no table.

-- Functions used in check constraints run as the person writing the row.
grant execute on function public.valid_airports(text[]), public.valid_tags(text[]) to authenticated, service_role;
grant execute on function public.keep_alive() to service_role;
