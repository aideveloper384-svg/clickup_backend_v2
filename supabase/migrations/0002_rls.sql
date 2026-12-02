-- 0002_rls.sql
-- RLS helpers, policies, and final grants. No policy uses USING(true)/WITH CHECK(true).
-- All helpers are narrow SECURITY DEFINER functions with search_path = '' and
-- schema-qualified objects; they bypass RLS as table owner, which avoids recursion.

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.spaces enable row level security;
alter table public.lists enable row level security;
alter table public.tasks enable row level security;
alter table public.subtasks enable row level security;
alter table public.task_assignees enable row level security;
alter table public.invitations enable row level security;

-- ---------------------------------------------------------------
-- Membership helpers
-- ---------------------------------------------------------------
create or replace function public.current_workspace_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select wm.workspace_id
  from public.workspace_members wm
  where wm.user_id = auth.uid();
$$;

create or replace function public.current_workspace_role(p_workspace_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select wm.role
  from public.workspace_members wm
  where p_workspace_id is not null
    and wm.workspace_id = p_workspace_id
    and wm.user_id = auth.uid()
  limit 1;
$$;

create or replace function public.is_workspace_admin(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_workspace_role(p_workspace_id) = 'ADMIN', false);
$$;

-- ADMIN/MEMBER may write ordinary workspace content. GUEST is SELECT-only.
create or replace function public.can_write_workspace(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_workspace_role(p_workspace_id) in ('ADMIN', 'MEMBER'), false);
$$;

-- Validates both inputs and prevents arbitrary membership probing: the caller
-- must be an ADMIN/MEMBER of the workspace being checked.
create or replace function public.user_is_workspace_member(p_workspace_id uuid, p_user_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_workspace_id is null or p_user_id is null then
    return false;
  end if;

  if not public.can_write_workspace(p_workspace_id) then
    return false;
  end if;

  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return false;
  end if;

  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    return false;
  end if;

  return exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = p_user_id
  );
end;
$$;

revoke all on function public.current_workspace_ids() from public, anon, authenticated;
revoke all on function public.current_workspace_role(uuid) from public, anon, authenticated;
revoke all on function public.is_workspace_admin(uuid) from public, anon, authenticated;
revoke all on function public.can_write_workspace(uuid) from public, anon, authenticated;
revoke all on function public.user_is_workspace_member(uuid, uuid) from public, anon, authenticated;
grant execute on function public.current_workspace_ids() to authenticated;
grant execute on function public.current_workspace_role(uuid) to authenticated;
grant execute on function public.is_workspace_admin(uuid) to authenticated;
grant execute on function public.can_write_workspace(uuid) to authenticated;
grant execute on function public.user_is_workspace_member(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------

-- profiles: id/email are immutable for callers; email is locked down by the
-- column-level UPDATE grant below (bootstrap RPC runs as owner and may set it).
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid());

create policy profiles_insert_own on public.profiles
  for insert to authenticated
  with check (id = auth.uid());

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy workspaces_select_member on public.workspaces
  for select to authenticated
  using (id in (select public.current_workspace_ids()));

create policy workspaces_insert_creator on public.workspaces
  for insert to authenticated
  with check (created_by = auth.uid());

create policy workspaces_update_admin on public.workspaces
  for update to authenticated
  using (public.is_workspace_admin(id))
  with check (public.is_workspace_admin(id));

create policy workspaces_delete_admin on public.workspaces
  for delete to authenticated
  using (public.is_workspace_admin(id));

create policy workspace_members_select_member on public.workspace_members
  for select to authenticated
  using (workspace_id in (select public.current_workspace_ids()));

create policy workspace_members_insert_admin on public.workspace_members
  for insert to authenticated
  with check (
    public.is_workspace_admin(workspace_id)
    and (role <> 'ADMIN' or public.is_workspace_admin(workspace_id))
  );

create policy workspace_members_update_admin on public.workspace_members
  for update to authenticated
  using (public.is_workspace_admin(workspace_id))
  with check (public.is_workspace_admin(workspace_id));

create policy workspace_members_delete_admin on public.workspace_members
  for delete to authenticated
  using (public.is_workspace_admin(workspace_id));

create policy spaces_select_member on public.spaces
  for select to authenticated
  using (workspace_id in (select public.current_workspace_ids()));

create policy spaces_insert_writer on public.spaces
  for insert to authenticated
  with check (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

create policy spaces_update_writer on public.spaces
  for update to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  )
  with check (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

create policy spaces_delete_writer on public.spaces
  for delete to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

create policy lists_select_member on public.lists
  for select to authenticated
  using (
    exists (
      select 1 from public.spaces s
      where s.id = space_id
        and s.workspace_id in (select public.current_workspace_ids())
    )
  );

create policy lists_insert_writer on public.lists
  for insert to authenticated
  with check (
    exists (
      select 1 from public.spaces s
      where s.id = space_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  );

create policy lists_update_writer on public.lists
  for update to authenticated
  using (
    exists (
      select 1 from public.spaces s
      where s.id = space_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  )
  with check (
    exists (
      select 1 from public.spaces s
      where s.id = space_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  );

create policy lists_delete_writer on public.lists
  for delete to authenticated
  using (
    exists (
      select 1 from public.spaces s
      where s.id = space_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  );

create policy tasks_select_member on public.tasks
  for select to authenticated
  using (
    exists (
      select 1
      from public.lists l
      join public.spaces s on s.id = l.space_id
      where l.id = list_id
        and s.workspace_id in (select public.current_workspace_ids())
    )
  );

create policy tasks_insert_writer on public.tasks
  for insert to authenticated
  with check (
    creator_id = auth.uid()
    and exists (
      select 1
      from public.lists l
      join public.spaces s on s.id = l.space_id
      where l.id = list_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  );

create policy tasks_update_writer on public.tasks
  for update to authenticated
  using (
    exists (
      select 1
      from public.lists l
      join public.spaces s on s.id = l.space_id
      where l.id = list_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  )
  with check (
    exists (
      select 1
      from public.lists l
      join public.spaces s on s.id = l.space_id
      where l.id = list_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  );

create policy tasks_delete_writer on public.tasks
  for delete to authenticated
  using (
    exists (
      select 1
      from public.lists l
      join public.spaces s on s.id = l.space_id
      where l.id = list_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  );

create policy subtasks_select_member on public.subtasks
  for select to authenticated
  using (
    exists (
      select 1
      from public.tasks t
      join public.lists l on l.id = t.list_id
      join public.spaces s on s.id = l.space_id
      where t.id = task_id
        and s.workspace_id in (select public.current_workspace_ids())
    )
  );

create policy subtasks_insert_writer on public.subtasks
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.tasks t
      join public.lists l on l.id = t.list_id
      join public.spaces s on s.id = l.space_id
      where t.id = task_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  );

create policy subtasks_update_writer on public.subtasks
  for update to authenticated
  using (
    exists (
      select 1
      from public.tasks t
      join public.lists l on l.id = t.list_id
      join public.spaces s on s.id = l.space_id
      where t.id = task_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  )
  with check (
    exists (
      select 1
      from public.tasks t
      join public.lists l on l.id = t.list_id
      join public.spaces s on s.id = l.space_id
      where t.id = task_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  );

create policy subtasks_delete_writer on public.subtasks
  for delete to authenticated
  using (
    exists (
      select 1
      from public.tasks t
      join public.lists l on l.id = t.list_id
      join public.spaces s on s.id = l.space_id
      where t.id = task_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  );

create policy task_assignees_select_member on public.task_assignees
  for select to authenticated
  using (
    exists (
      select 1
      from public.tasks t
      join public.lists l on l.id = t.list_id
      join public.spaces s on s.id = l.space_id
      where t.id = task_id
        and s.workspace_id in (select public.current_workspace_ids())
    )
  );

create policy task_assignees_insert_writer on public.task_assignees
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.tasks t
      join public.lists l on l.id = t.list_id
      join public.spaces s on s.id = l.space_id
      where t.id = task_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
        and public.user_is_workspace_member(s.workspace_id, user_id)
    )
  );

-- No UPDATE grant is issued for task_assignees; task_id/user_id are immutable.
create policy task_assignees_update_writer on public.task_assignees
  for update to authenticated
  using (
    exists (
      select 1
      from public.tasks t
      join public.lists l on l.id = t.list_id
      join public.spaces s on s.id = l.space_id
      where t.id = task_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  )
  with check (
    exists (
      select 1
      from public.tasks t
      join public.lists l on l.id = t.list_id
      join public.spaces s on s.id = l.space_id
      where t.id = task_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
        and public.user_is_workspace_member(s.workspace_id, user_id)
    )
  );

create policy task_assignees_delete_writer on public.task_assignees
  for delete to authenticated
  using (
    exists (
      select 1
      from public.tasks t
      join public.lists l on l.id = t.list_id
      join public.spaces s on s.id = l.space_id
      where t.id = task_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  );

-- Invitee visibility uses the JWT email claim; admins use the helper.
create policy invitations_select_admin_or_invitee on public.invitations
  for select to authenticated
  using (
    public.is_workspace_admin(workspace_id)
    or (
      status = 'PENDING'
      and expires_at > now()
      and coalesce(auth.jwt() ->> 'email', '') <> ''
      and email = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

create policy invitations_insert_admin on public.invitations
  for insert to authenticated
  with check (public.is_workspace_admin(workspace_id) and invited_by = auth.uid());

create policy invitations_update_admin on public.invitations
  for update to authenticated
  using (public.is_workspace_admin(workspace_id))
  with check (public.is_workspace_admin(workspace_id));

create policy invitations_delete_admin on public.invitations
  for delete to authenticated
  using (public.is_workspace_admin(workspace_id));

-- ---------------------------------------------------------------
-- Final grants: anon gets nothing; authenticated gets only what policies allow.
-- Column grants also lock immutable fields (profiles.email/id,
-- workspace_members.id/workspace_id/user_id, subtasks.task_id, invitations token).
-- ---------------------------------------------------------------
revoke all on table
  public.profiles,
  public.workspaces,
  public.workspace_members,
  public.spaces,
  public.lists,
  public.tasks,
  public.subtasks,
  public.task_assignees,
  public.invitations
  from anon, authenticated;

grant select on public.profiles to authenticated;
grant insert (id, email, full_name, avatar_url, active_workspace_id) on public.profiles to authenticated;
grant update (full_name, avatar_url, active_workspace_id) on public.profiles to authenticated;

grant select, insert, update, delete on public.workspaces to authenticated;

grant select on public.workspace_members to authenticated;
grant insert (workspace_id, user_id, role, joined_at) on public.workspace_members to authenticated;
grant update (role) on public.workspace_members to authenticated;
grant delete on public.workspace_members to authenticated;

grant select, insert, update, delete on public.spaces to authenticated;
grant select, insert, update, delete on public.lists to authenticated;
grant select, insert, update, delete on public.tasks to authenticated;

grant select, insert, delete on public.subtasks to authenticated;
grant update (name, status, priority, details, due_date, time_estimate_minutes, position) on public.subtasks to authenticated;

grant select, insert, delete on public.task_assignees to authenticated;

grant select, insert, delete on public.invitations to authenticated;
grant update (role, status, expires_at) on public.invitations to authenticated;
