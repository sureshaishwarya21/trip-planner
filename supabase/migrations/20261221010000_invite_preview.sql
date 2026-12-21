-- Lets a signed-in person holding an invite token see which group it's for
-- before joining. Reveals only the group's name, and only to token holders.
create function public.invite_preview(p_token text)
returns table (group_id uuid, group_name text, already_member boolean, removed boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id,
         g.name,
         exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = (select auth.uid())),
         exists (select 1 from public.group_removals r where r.group_id = g.id and r.user_id = (select auth.uid()))
  from public.group_invites i
  join public.groups g on g.id = i.group_id
  where i.token = p_token;
$$;

revoke all on function public.invite_preview(text) from public, anon;
grant execute on function public.invite_preview(text) to authenticated;
