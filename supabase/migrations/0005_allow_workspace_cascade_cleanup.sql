-- 0005_allow_workspace_cascade_cleanup.sql
-- A workspace deletion (or auth user deletion cascading through memberships)
-- must not be blocked by the "last ADMIN" guard. The guard still applies to
-- direct membership DELETE/UPDATE operations while the workspace exists.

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

    -- During a cascade from public.workspaces (or auth.users), the parent
    -- workspace is already gone. Removing its last membership is required.
    if not exists (
      select 1 from public.workspaces w where w.id = v_workspace_id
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
