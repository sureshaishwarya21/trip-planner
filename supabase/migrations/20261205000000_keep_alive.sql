-- Trivial function the daily keep-alive job calls so a free-tier project
-- never pauses for inactivity. It reads no data.
create or replace function public.keep_alive()
returns timestamptz
language sql
stable
security invoker
set search_path = ''
as $$
  select now();
$$;

revoke all on function public.keep_alive() from public;
grant execute on function public.keep_alive() to anon, authenticated;
