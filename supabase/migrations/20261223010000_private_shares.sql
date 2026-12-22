-- Security fix (QA finding C1, 2026-12-21). Citizenship, visa note, budget comfort
-- and phone used to be readable by an organizer of any group the person was in.
-- Now an organizer sees them only for a group where the person confirmed setup
-- on the web page, and only while that person is still in the group.

create table public.private_shares (
  user_id uuid not null references auth.users (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, group_id)
);
alter table public.private_shares enable row level security;
create policy private_shares_select on public.private_shares for select to authenticated
  using (user_id = (select auth.uid()));
create policy private_shares_insert on public.private_shares for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_group_member(group_id));
grant select, insert on public.private_shares to authenticated;
grant select, insert, update, delete on public.private_shares to service_role;

create function public.shares_private_with_me(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.private_shares s
    join public.group_members me on me.group_id = s.group_id
    join public.group_members them on them.group_id = s.group_id and them.user_id = s.user_id
    where s.user_id = p_user_id
      and me.user_id = (select auth.uid())
      and me.role = 'organizer'
  );
$$;
revoke execute on function public.shares_private_with_me(uuid) from public;
grant execute on function public.shares_private_with_me(uuid) to authenticated, service_role;

drop policy profile_details_select on public.profile_details;
create policy profile_details_select on public.profile_details for select to authenticated
  using (user_id = (select auth.uid()) or public.shares_private_with_me(user_id));
