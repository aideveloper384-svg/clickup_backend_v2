-- 0006_self_service_deletion_and_route_hardening.sql
-- Fixes two authorization edge cases found during verification:
--   1. Deleting an auth user cascades workspace_members while its workspace
--      still exists. The last-ADMIN trigger must allow that legitimate cascade,
--      but must still block direct removal of the last ADMIN.
--   2. delete_current_user() should remove workspaces where the caller is the
--      only member (so no orphaned default workspace remains), while leaving
--      shared workspaces intact for the other members.

create or replace function public.prevent_removal_of_last_workspace_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
  v_admin_count integer;
begin
  if tg_op = 'DELETE' then
    v_workspace_id := old.workspace_id;
    if old.role <> 'ADMIN' then
      return old;
    end if;

    -- A cascade from public.workspaces removes the parent first; a cascade
    -- from auth.users removes the user row. Neither is an authorization
    -- bypass by a client: direct member DELETE/UPDATE calls still hit the
    -- guard below while both parent records exist.
    if not exists (
      select 1 from public.workspaces w where w.id = v_workspace_id
    ) or not exists (
      select 1 from auth.users u where u.id = old.user_id
    ) then
      return old;
    end if;
  elsif tg_op = 'UPDATE' then
    v_workspace_id := old.workspace_id;
    if old.role <> 'ADMIN' or (new.workspace_id = old.workspace_id and new.role = 'ADMIN') then
      return new;
    end if;
  else
    return null;
  end if;

  select count(*)::integer
  into v_admin_count
  from public.workspace_members wm
  where wm.workspace_id = v_workspace_id
    and wm.role = 'ADMIN';

  if v_admin_count <= 1 then
    raise exception 'workspace must keep at least one ADMIN';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.prevent_removal_of_last_workspace_admin() from public, anon, authenticated;
grant execute on function public.prevent_removal_of_last_workspace_admin() to postgres;

create or replace function public.delete_current_user()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_workspace_id uuid;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  -- Remove only workspaces where the caller is the sole member. Shared
  -- workspaces must remain available to their other members.
  for v_workspace_id in
    select wm.workspace_id
    from public.workspace_members wm
    where wm.user_id = v_user_id
    group by wm.workspace_id
    having count(*) = 1
  loop
    delete from public.workspaces w
    where w.id = v_workspace_id
      and not exists (
        select 1 from public.workspace_members other
        where other.workspace_id = v_workspace_id
          and other.user_id <> v_user_id
      );
  end loop;

  delete from public.profiles where id = v_user_id;
  delete from auth.users where id = v_user_id;

  return true;
end;
$$;

revoke all on function public.delete_current_user() from public, anon, authenticated;
grant execute on function public.delete_current_user() to authenticated;

comment on function public.delete_current_user() is
  'Deletes the authenticated user, their profile, and sole-member workspaces. Shared workspaces are preserved for their remaining members.';
