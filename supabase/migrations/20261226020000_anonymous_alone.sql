-- Wave 2 follow-up (PM, Dec 22): warn someone choosing the anonymous calendar
-- mode when they'd be the only anonymous person on an active trip, since
-- organizers might guess it's them. Returns only true or false about the
-- caller's own trips: no names, no counts.
create function public.anonymous_alone()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.group_members gm
    join public.trips t on t.group_id = gm.group_id and t.status <> 'done'
    where gm.user_id = auth.uid()
      and not exists (
        select 1
        from public.group_members o
        join public.calendar_prefs p on p.user_id = o.user_id and p.privacy = 'anonymous'
        where o.group_id = gm.group_id and o.user_id <> auth.uid()
      )
  );
$$;
revoke execute on function public.anonymous_alone() from public, anon;
grant execute on function public.anonymous_alone() to authenticated, service_role;
