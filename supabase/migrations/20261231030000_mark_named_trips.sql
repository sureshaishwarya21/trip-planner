-- PM, Dec 23: mark the "Paris January" and "Calendar test" trips internal and
-- make sure the cabin trip counts. Each name rule touches at most one trip:
-- if a rule matches none or several, it changes nothing and says so, and the
-- PM switches the trip on /admin instead. No other trip is touched.

create function public.mark_named_trips()
returns table (rule text, matched integer, flagged uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r record;
  ids uuid[];
begin
  for r in
    select * from (values
      ('Paris January', true, '^\s*paris\s+jan(uary)?\s*$'),
      ('Calendar test', true, '^\s*calendar\s+test\s*$'),
      ('Cabin trip', false, '^\s*(the\s+)?cabin(\s+trip)?\s*$')
    ) as v(rule, internal, pattern)
  loop
    select coalesce(array_agg(t.id), '{}') into ids from public.trips t where t.name ~* r.pattern;
    if cardinality(ids) = 1 then
      insert into public.trip_flags (trip_id, internal) values (ids[1], r.internal)
      on conflict (trip_id) do update set internal = excluded.internal, set_at = now();
      rule := r.rule; matched := 1; flagged := ids[1];
    else
      rule := r.rule; matched := cardinality(ids); flagged := null;
    end if;
    raise notice 'mark_named_trips: % matched %, %', r.rule, cardinality(ids), case when cardinality(ids) = 1 then 'flagged' else 'left alone' end;
    return next;
  end loop;
end;
$$;
revoke execute on function public.mark_named_trips() from public, anon, authenticated;
grant execute on function public.mark_named_trips() to service_role;

select * from public.mark_named_trips();
