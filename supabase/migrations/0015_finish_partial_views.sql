-- 0015_finish_partial_views.sql
-- Saved-view visibility enforcement, named filters, personal lists and
-- priorities, focus mode, and workload capacity. No USING (true).

-- Mute suppresses Important inbox rows (assignment and mention).
create or replace function public.record_inbox_item(
  p_workspace_id uuid,
  p_recipient_id uuid,
  p_actor_id uuid,
  p_kind text,
  p_title text,
  p_task_id uuid,
  p_comment_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_recipient_id is null or p_workspace_id is null then
    return;
  end if;
  if p_actor_id is not null and p_recipient_id = p_actor_id then
    return;
  end if;
  if not public.inbox_recipient_is_member(p_workspace_id, p_recipient_id) then
    return;
  end if;
  if not exists (select 1 from auth.users u where u.id = p_recipient_id) then
    return;
  end if;
  if p_kind in ('assignment', 'mention')
     and p_task_id is not null
     and exists (
       select 1 from public.inbox_mutes m
       where m.user_id = p_recipient_id and m.task_id = p_task_id
     ) then
    return;
  end if;
  insert into public.inbox_items (
    workspace_id, recipient_id, actor_id, kind, title, task_id, comment_id
  ) values (
    p_workspace_id, p_recipient_id, p_actor_id, p_kind,
    pg_catalog.left(btrim(p_title), 500), p_task_id, p_comment_id
  );
exception
  when foreign_key_violation then
    return;
end;
$$;

-- Private views: creator only. Protected: members read, creator or admin write/delete.
-- Required: members read and update, only an admin deletes. Default: members read and write.
drop policy if exists saved_views_select on public.saved_views;
create policy saved_views_select on public.saved_views
  for select to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and (
      visibility <> 'private'
      or created_by = auth.uid()
    )
  );

drop policy if exists saved_views_update on public.saved_views;
create policy saved_views_update on public.saved_views
  for update to authenticated
  using (
    public.can_write_workspace(workspace_id)
    and (
      (visibility = 'private' and created_by = auth.uid())
      or (visibility = 'default' and public.can_write_workspace(workspace_id))
      or (visibility = 'protected' and (created_by = auth.uid() or public.is_workspace_admin(workspace_id)))
      or (visibility = 'required' and public.can_write_workspace(workspace_id))
    )
  )
  with check (
    workspace_id in (select public.current_workspace_ids())
    and (
      (visibility = 'private' and created_by = auth.uid())
      or visibility = 'default'
      or (visibility = 'protected' and (created_by = auth.uid() or public.is_workspace_admin(workspace_id)))
      or (visibility = 'required' and public.can_write_workspace(workspace_id))
    )
  );

drop policy if exists saved_views_delete on public.saved_views;
create policy saved_views_delete on public.saved_views
  for delete to authenticated
  using (
    (visibility = 'private' and created_by = auth.uid())
    or (visibility = 'default' and public.can_write_workspace(workspace_id))
    or (visibility = 'protected' and (created_by = auth.uid() or public.is_workspace_admin(workspace_id)))
    or (visibility = 'required' and public.is_workspace_admin(workspace_id))
  );

create table if not exists public.saved_filters (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  list_id uuid not null references public.lists(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint saved_filters_name_length check (char_length(btrim(name)) between 1 and 80),
  constraint saved_filters_object check (jsonb_typeof(filters) = 'object')
);

create table if not exists public.personal_priorities (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  position integer not null default 0,
  primary key (user_id, task_id)
);

create table if not exists public.user_workspace_settings (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  focus_mode boolean not null default false,
  personal_list_id uuid references public.lists(id) on delete set null,
  daily_capacity_minutes integer not null default 480,
  primary key (workspace_id, user_id),
  constraint user_workspace_capacity_check check (daily_capacity_minutes between 0 and 1440)
);

alter table public.saved_filters enable row level security;
alter table public.personal_priorities enable row level security;
alter table public.user_workspace_settings enable row level security;

create policy saved_filters_all on public.saved_filters
  for all to authenticated
  using (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()))
  with check (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()));

create policy personal_priorities_all on public.personal_priorities
  for all to authenticated
  using (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()))
  with check (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()));

create policy user_workspace_settings_all on public.user_workspace_settings
  for all to authenticated
  using (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()))
  with check (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()));

revoke all on table public.saved_filters from anon, authenticated;
revoke all on table public.personal_priorities from anon, authenticated;
revoke all on table public.user_workspace_settings from anon, authenticated;
grant select, insert, update, delete on table public.saved_filters to authenticated;
grant select, insert, update, delete on table public.personal_priorities to authenticated;
grant select, insert, update, delete on table public.user_workspace_settings to authenticated;
