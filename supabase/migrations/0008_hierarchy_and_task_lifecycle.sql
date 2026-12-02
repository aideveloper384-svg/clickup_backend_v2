-- 0008_hierarchy_and_task_lifecycle.sql
-- Additive migration for complete Workspace Hierarchy (Spaces, nested Folders,
-- folderless/nested Lists, Favorites, Recents, Sidebar Sections, Archive/Trash)
-- and complete Task Lifecycle (custom sequential Task IDs, custom statuses &
-- status groups, Tags, Watchers, nested Subtasks, Checklists & Templates,
-- Tasks in Multiple Lists, Start/Due/Duration, Private & Recurring tasks).
-- All tables enforce strict workspace-scoped RLS. No USING(true)/WITH CHECK(true).

-- ---------------------------------------------------------------
-- 1) Workspace sequence & prefix for readable sequential Task IDs
-- ---------------------------------------------------------------
alter table public.workspaces
  add column if not exists task_prefix text not null default 'CU',
  add column if not exists task_seq integer not null default 0;

-- ---------------------------------------------------------------
-- 2) Spaces: ordering + Archive/Trash soft delete
-- ---------------------------------------------------------------
alter table public.spaces
  add column if not exists position integer not null default 0,
  add column if not exists archived_at timestamptz,
  add column if not exists deleted_at timestamptz;

create index if not exists spaces_workspace_position_idx
  on public.spaces (workspace_id, position);

-- ---------------------------------------------------------------
-- 3) Folders (supports parent_folder_id for nested subfolders)
-- ---------------------------------------------------------------
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  parent_folder_id uuid references public.folders(id) on delete cascade,
  name text not null,
  color text not null default 'indigo-500',
  is_private boolean not null default false,
  position integer not null default 0,
  archived_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint folders_name_not_blank check (btrim(name) <> '' and char_length(name) <= 200),
  constraint folders_color_length check (char_length(color) <= 100),
  constraint folders_no_self_parent check (parent_folder_id is null or parent_folder_id <> id)
);

create index if not exists folders_space_id_idx on public.folders (space_id);
create index if not exists folders_parent_folder_id_idx on public.folders (parent_folder_id);
create index if not exists folders_space_position_idx on public.folders (space_id, position);

create trigger folders_set_updated_at before update on public.folders
  for each row execute function public.set_updated_at();

create or replace function public.validate_folder_hierarchy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent_space uuid;
  v_cursor uuid;
  v_steps integer := 0;
begin
  if new.parent_folder_id is null then
    return new;
  end if;

  if new.parent_folder_id = new.id then
    raise exception 'Folder cannot be its own parent';
  end if;

  select f.space_id into v_parent_space
  from public.folders f
  where f.id = new.parent_folder_id;

  if v_parent_space is null then
    raise exception 'Parent folder not found';
  end if;

  if v_parent_space <> new.space_id then
    raise exception 'Parent folder must belong to the same space';
  end if;

  v_cursor := new.parent_folder_id;
  while v_cursor is not null and v_steps < 32 loop
    if v_cursor = new.id then
      raise exception 'Folder hierarchy cycle detected';
    end if;
    select f.parent_folder_id into v_cursor
    from public.folders f
    where f.id = v_cursor;
    v_steps := v_steps + 1;
  end loop;

  return new;
end;
$$;

create trigger folders_validate_hierarchy
  before insert or update of space_id, parent_folder_id on public.folders
  for each row execute function public.validate_folder_hierarchy();

revoke all on function public.validate_folder_hierarchy() from public, anon, authenticated;
grant execute on function public.validate_folder_hierarchy() to postgres;

-- ---------------------------------------------------------------
-- 4) Lists: optional folder_id, metadata (owner, priority, info, color),
--    position, Archive/Trash
-- ---------------------------------------------------------------
alter table public.lists
  add column if not exists folder_id uuid references public.folders(id) on delete set null,
  add column if not exists owner_id uuid references auth.users(id) on delete set null,
  add column if not exists priority text not null default '' check (priority in ('urgent', 'high', 'normal', 'low', '')),
  add column if not exists info text,
  add column if not exists color text,
  add column if not exists position integer not null default 0,
  add column if not exists archived_at timestamptz,
  add column if not exists deleted_at timestamptz;

alter table public.lists drop constraint if exists lists_info_length;
alter table public.lists add constraint lists_info_length
  check (info is null or char_length(info) <= 5000);

create index if not exists lists_folder_id_idx on public.lists (folder_id);
create index if not exists lists_space_position_idx on public.lists (space_id, position);

-- ---------------------------------------------------------------
-- 5) Custom statuses & status groups (open | active | done | closed)
-- ---------------------------------------------------------------
create table if not exists public.custom_statuses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  list_id uuid references public.lists(id) on delete cascade,
  name text not null,
  status_group text not null check (status_group in ('open', 'active', 'done', 'closed')),
  color text not null default '#656f7d',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint custom_statuses_name_not_blank check (btrim(name) <> '' and char_length(name) <= 80),
  constraint custom_statuses_color_length check (char_length(color) <= 40)
);

create index if not exists custom_statuses_workspace_idx on public.custom_statuses (workspace_id, position);
create index if not exists custom_statuses_list_idx on public.custom_statuses (list_id, position);

create trigger custom_statuses_set_updated_at before update on public.custom_statuses
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------
-- 6) Tasks: sequential custom_id, custom status fields, start_date,
--    duration_minutes, private, recurring, merge, Archive/Trash
-- ---------------------------------------------------------------
alter table public.tasks
  add column if not exists custom_id text,
  add column if not exists parent_task_id uuid references public.tasks(id) on delete cascade,
  add column if not exists status_id uuid references public.custom_statuses(id) on delete set null,
  add column if not exists status_group text not null default 'open' check (status_group in ('open', 'active', 'done', 'closed')),
  add column if not exists status_label text,
  add column if not exists start_date timestamptz,
  add column if not exists duration_minutes integer check (duration_minutes is null or duration_minutes >= 0),
  add column if not exists is_private boolean not null default false,
  add column if not exists recurrence_rule text,
  add column if not exists recurrence_next_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists merged_into_task_id uuid references public.tasks(id) on delete set null;

create index if not exists tasks_parent_task_id_idx on public.tasks (parent_task_id);
create index if not exists tasks_custom_id_idx on public.tasks (custom_id);
create index if not exists tasks_archived_deleted_idx on public.tasks (list_id, archived_at, deleted_at);

create or replace function public.assign_task_custom_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
  v_prefix text;
  v_seq integer;
begin
  if new.custom_id is null or btrim(new.custom_id) = '' then
    select s.workspace_id into v_workspace_id
    from public.lists l
    join public.spaces s on s.id = l.space_id
    where l.id = new.list_id;

    if v_workspace_id is not null then
      update public.workspaces w
      set task_seq = w.task_seq + 1
      where w.id = v_workspace_id
      returning coalesce(nullif(btrim(w.task_prefix), ''), 'CU'), w.task_seq
      into v_prefix, v_seq;

      if v_seq is not null then
        new.custom_id := v_prefix || '-' || v_seq::text;
      end if;
    end if;
  end if;

  if new.status_label is null or btrim(new.status_label) = '' then
    new.status_label := case new.status
      when 'in_progress' then 'In Progress'
      when 'completed' then 'Completed'
      else 'To do'
    end;
  end if;

  if new.status_group is null or btrim(new.status_group) = '' then
    new.status_group := case new.status
      when 'in_progress' then 'active'
      when 'completed' then 'done'
      else 'open'
    end;
  end if;

  return new;
end;
$$;

drop trigger if exists tasks_assign_custom_id on public.tasks;
create trigger tasks_assign_custom_id
  before insert on public.tasks
  for each row execute function public.assign_task_custom_id();

revoke all on function public.assign_task_custom_id() from public, anon, authenticated;
grant execute on function public.assign_task_custom_id() to postgres;

-- Backfill custom_id on any existing tasks cleanly
do $$
declare
  r record;
  v_seq integer;
  v_prefix text;
begin
  for r in
    select t.id as task_id, s.workspace_id
    from public.tasks t
    join public.lists l on l.id = t.list_id
    join public.spaces s on s.id = l.space_id
    where t.custom_id is null
    order by t.created_at asc, t.id asc
  loop
    update public.workspaces w
    set task_seq = w.task_seq + 1
    where w.id = r.workspace_id
    returning coalesce(nullif(btrim(w.task_prefix), ''), 'CU'), w.task_seq
    into v_prefix, v_seq;

    update public.tasks
    set custom_id = v_prefix || '-' || v_seq::text,
        status_label = coalesce(status_label, case status when 'in_progress' then 'In Progress' when 'completed' then 'Completed' else 'To do' end),
        status_group = coalesce(status_group, case status when 'in_progress' then 'active' when 'completed' then 'done' else 'open' end)
    where id = r.task_id;
  end loop;
end $$;

-- ---------------------------------------------------------------
-- 7) Subtasks: nested parent_subtask_id, start/duration, soft delete
-- ---------------------------------------------------------------
alter table public.subtasks
  add column if not exists parent_subtask_id uuid references public.subtasks(id) on delete cascade,
  add column if not exists start_date timestamptz,
  add column if not exists duration_minutes integer check (duration_minutes is null or duration_minutes >= 0),
  add column if not exists archived_at timestamptz,
  add column if not exists deleted_at timestamptz;

create index if not exists subtasks_parent_subtask_id_idx on public.subtasks (parent_subtask_id);

-- ---------------------------------------------------------------
-- 8) Tasks in Multiple Lists (TIML)
-- ---------------------------------------------------------------
create table if not exists public.task_lists (
  task_id uuid not null references public.tasks(id) on delete cascade,
  list_id uuid not null references public.lists(id) on delete cascade,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (task_id, list_id)
);

create index if not exists task_lists_list_id_idx on public.task_lists (list_id);

insert into public.task_lists (task_id, list_id, is_primary)
select t.id, t.list_id, true
from public.tasks t
on conflict (task_id, list_id) do nothing;

create or replace function public.sync_primary_task_list()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.task_lists
  set is_primary = false
  where task_id = new.id
    and list_id <> new.list_id
    and is_primary = true;

  insert into public.task_lists (task_id, list_id, is_primary)
  values (new.id, new.list_id, true)
  on conflict (task_id, list_id) do update set is_primary = true;

  return new;
end;
$$;

drop trigger if exists tasks_sync_primary_list on public.tasks;
create trigger tasks_sync_primary_list
  after insert or update of list_id on public.tasks
  for each row execute function public.sync_primary_task_list();

revoke all on function public.sync_primary_task_list() from public, anon, authenticated;
grant execute on function public.sync_primary_task_list() to postgres;

-- ---------------------------------------------------------------
-- 9) Tags, Task Tags, Watchers, Checklists & Templates
-- ---------------------------------------------------------------
create table if not exists public.tags (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  color text not null default '#6366f1',
  created_at timestamptz not null default now(),
  constraint tags_name_not_blank check (btrim(name) <> '' and char_length(name) <= 50),
  constraint tags_color_length check (char_length(color) <= 40)
);

create unique index if not exists tags_workspace_lower_name_uidx
  on public.tags (workspace_id, lower(btrim(name)));

create table if not exists public.task_tags (
  task_id uuid not null references public.tasks(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (task_id, tag_id)
);

create index if not exists task_tags_tag_id_idx on public.task_tags (tag_id);

create table if not exists public.task_watchers (
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (task_id, user_id)
);

create index if not exists task_watchers_user_id_idx on public.task_watchers (user_id);

create table if not exists public.checklists (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  name text not null default 'Checklist',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint checklists_name_not_blank check (btrim(name) <> '' and char_length(name) <= 200)
);

create index if not exists checklists_task_id_idx on public.checklists (task_id, position);

create trigger checklists_set_updated_at before update on public.checklists
  for each row execute function public.set_updated_at();

create table if not exists public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  checklist_id uuid not null references public.checklists(id) on delete cascade,
  content text not null,
  is_resolved boolean not null default false,
  assignee_id uuid references auth.users(id) on delete set null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint checklist_items_content_not_blank check (btrim(content) <> '' and char_length(content) <= 500)
);

create index if not exists checklist_items_checklist_id_idx on public.checklist_items (checklist_id, position);

create trigger checklist_items_set_updated_at before update on public.checklist_items
  for each row execute function public.set_updated_at();

create table if not exists public.checklist_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  items jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint checklist_templates_name_not_blank check (btrim(name) <> '' and char_length(name) <= 200)
);

create index if not exists checklist_templates_workspace_idx on public.checklist_templates (workspace_id);

create trigger checklist_templates_set_updated_at before update on public.checklist_templates
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------
-- 10) Favorites, Recents, and Custom Sidebar Sections
-- ---------------------------------------------------------------
create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null check (entity_type in ('space', 'folder', 'list', 'task')),
  entity_id uuid not null,
  label text,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  constraint favorites_unique unique (user_id, workspace_id, entity_type, entity_id)
);

create index if not exists favorites_user_workspace_idx on public.favorites (user_id, workspace_id, position);

create table if not exists public.recents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null check (entity_type in ('space', 'folder', 'list', 'task')),
  entity_id uuid not null,
  label text,
  visited_at timestamptz not null default now(),
  constraint recents_unique unique (user_id, workspace_id, entity_type, entity_id)
);

create index if not exists recents_user_workspace_idx on public.recents (user_id, workspace_id, visited_at desc);

create table if not exists public.sidebar_sections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  position integer not null default 0,
  is_collapsed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sidebar_sections_name_not_blank check (btrim(name) <> '' and char_length(name) <= 100)
);

create index if not exists sidebar_sections_user_workspace_idx
  on public.sidebar_sections (user_id, workspace_id, position);

create trigger sidebar_sections_set_updated_at before update on public.sidebar_sections
  for each row execute function public.set_updated_at();

create table if not exists public.sidebar_section_items (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.sidebar_sections(id) on delete cascade,
  entity_type text not null check (entity_type in ('space', 'folder', 'list')),
  entity_id uuid not null,
  position integer not null default 0,
  constraint sidebar_section_items_unique unique (section_id, entity_type, entity_id)
);

create index if not exists sidebar_section_items_section_idx
  on public.sidebar_section_items (section_id, position);

-- ---------------------------------------------------------------
-- 11) RLS Helpers (non-recursive SECURITY DEFINER)
-- ---------------------------------------------------------------
create or replace function public.task_workspace_id(p_task_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.workspace_id
  from public.tasks t
  join public.lists l on l.id = t.list_id
  join public.spaces s on s.id = l.space_id
  where t.id = p_task_id
  limit 1;
$$;

create or replace function public.can_view_private_task(
  p_task_id uuid,
  p_list_id uuid,
  p_creator_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
begin
  if p_creator_id = auth.uid() then
    return true;
  end if;

  select s.workspace_id into v_workspace_id
  from public.lists l
  join public.spaces s on s.id = l.space_id
  where l.id = p_list_id;

  if v_workspace_id is null then
    return false;
  end if;

  if public.is_workspace_admin(v_workspace_id) then
    return true;
  end if;

  return exists (
    select 1 from public.task_assignees ta
    where ta.task_id = p_task_id and ta.user_id = auth.uid()
  ) or exists (
    select 1 from public.task_watchers tw
    where tw.task_id = p_task_id and tw.user_id = auth.uid()
  );
end;
$$;

create or replace function public.can_view_task(p_task_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_list_id uuid;
  v_creator_id uuid;
  v_is_private boolean;
  v_workspace_id uuid;
begin
  select t.list_id, t.creator_id, t.is_private
  into v_list_id, v_creator_id, v_is_private
  from public.tasks t
  where t.id = p_task_id;

  if v_list_id is null then
    return false;
  end if;

  select s.workspace_id into v_workspace_id
  from public.lists l
  join public.spaces s on s.id = l.space_id
  where l.id = v_list_id;

  if v_workspace_id is null or public.current_workspace_role(v_workspace_id) is null then
    return false;
  end if;

  if not v_is_private then
    return true;
  end if;

  return public.can_view_private_task(p_task_id, v_list_id, v_creator_id);
end;
$$;

revoke all on function public.task_workspace_id(uuid) from public, anon, authenticated;
revoke all on function public.can_view_private_task(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.can_view_task(uuid) from public, anon, authenticated;
grant execute on function public.task_workspace_id(uuid) to authenticated;
grant execute on function public.can_view_private_task(uuid, uuid, uuid) to authenticated;
grant execute on function public.can_view_task(uuid) to authenticated;

-- Update tasks SELECT policy to respect is_private
drop policy if exists tasks_select_member on public.tasks;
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
    and (
      is_private = false
      or public.can_view_private_task(id, list_id, creator_id)
    )
  );

-- ---------------------------------------------------------------
-- 12) Enable RLS + Policies + Grants on all new tables
-- ---------------------------------------------------------------
alter table public.folders enable row level security;
alter table public.custom_statuses enable row level security;
alter table public.task_lists enable row level security;
alter table public.tags enable row level security;
alter table public.task_tags enable row level security;
alter table public.task_watchers enable row level security;
alter table public.checklists enable row level security;
alter table public.checklist_items enable row level security;
alter table public.checklist_templates enable row level security;
alter table public.favorites enable row level security;
alter table public.recents enable row level security;
alter table public.sidebar_sections enable row level security;
alter table public.sidebar_section_items enable row level security;

-- Folders
create policy folders_select_member on public.folders
  for select to authenticated
  using (
    exists (
      select 1 from public.spaces s
      where s.id = space_id
        and s.workspace_id in (select public.current_workspace_ids())
    )
  );

create policy folders_insert_writer on public.folders
  for insert to authenticated
  with check (
    exists (
      select 1 from public.spaces s
      where s.id = space_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  );

create policy folders_update_writer on public.folders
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

create policy folders_delete_writer on public.folders
  for delete to authenticated
  using (
    exists (
      select 1 from public.spaces s
      where s.id = space_id
        and s.workspace_id in (select public.current_workspace_ids())
        and public.can_write_workspace(s.workspace_id)
    )
  );

-- Custom Statuses
create policy custom_statuses_select_member on public.custom_statuses
  for select to authenticated
  using (workspace_id in (select public.current_workspace_ids()));

create policy custom_statuses_insert_writer on public.custom_statuses
  for insert to authenticated
  with check (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

create policy custom_statuses_update_writer on public.custom_statuses
  for update to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  )
  with check (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

create policy custom_statuses_delete_writer on public.custom_statuses
  for delete to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

-- Task Lists (TIML)
create policy task_lists_select_member on public.task_lists
  for select to authenticated
  using (public.can_view_task(task_id));

create policy task_lists_insert_writer on public.task_lists
  for insert to authenticated
  with check (
    public.can_view_task(task_id)
    and exists (
      select 1 from public.lists l
      join public.spaces s on s.id = l.space_id
      where l.id = list_id
        and s.workspace_id = public.task_workspace_id(task_id)
        and public.can_write_workspace(s.workspace_id)
    )
  );

create policy task_lists_update_writer on public.task_lists
  for update to authenticated
  using (
    public.can_view_task(task_id)
    and public.can_write_workspace(public.task_workspace_id(task_id))
  )
  with check (
    public.can_view_task(task_id)
    and public.can_write_workspace(public.task_workspace_id(task_id))
  );

create policy task_lists_delete_writer on public.task_lists
  for delete to authenticated
  using (
    public.can_view_task(task_id)
    and public.can_write_workspace(public.task_workspace_id(task_id))
  );

-- Tags
create policy tags_select_member on public.tags
  for select to authenticated
  using (workspace_id in (select public.current_workspace_ids()));

create policy tags_insert_writer on public.tags
  for insert to authenticated
  with check (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

create policy tags_update_writer on public.tags
  for update to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  )
  with check (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

create policy tags_delete_writer on public.tags
  for delete to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

-- Task Tags
create policy task_tags_select_member on public.task_tags
  for select to authenticated
  using (public.can_view_task(task_id));

create policy task_tags_insert_writer on public.task_tags
  for insert to authenticated
  with check (
    public.can_view_task(task_id)
    and public.can_write_workspace(public.task_workspace_id(task_id))
    and exists (
      select 1 from public.tags tg
      where tg.id = tag_id
        and tg.workspace_id = public.task_workspace_id(task_id)
    )
  );

create policy task_tags_delete_writer on public.task_tags
  for delete to authenticated
  using (
    public.can_view_task(task_id)
    and public.can_write_workspace(public.task_workspace_id(task_id))
  );

-- Task Watchers
create policy task_watchers_select_member on public.task_watchers
  for select to authenticated
  using (public.can_view_task(task_id));

create policy task_watchers_insert_writer on public.task_watchers
  for insert to authenticated
  with check (
    public.can_view_task(task_id)
    and public.can_write_workspace(public.task_workspace_id(task_id))
    and public.user_is_workspace_member(public.task_workspace_id(task_id), user_id)
  );

create policy task_watchers_delete_writer on public.task_watchers
  for delete to authenticated
  using (
    public.can_view_task(task_id)
    and (
      user_id = auth.uid()
      or public.can_write_workspace(public.task_workspace_id(task_id))
    )
  );

-- Checklists
create policy checklists_select_member on public.checklists
  for select to authenticated
  using (public.can_view_task(task_id));

create policy checklists_insert_writer on public.checklists
  for insert to authenticated
  with check (
    public.can_view_task(task_id)
    and public.can_write_workspace(public.task_workspace_id(task_id))
  );

create policy checklists_update_writer on public.checklists
  for update to authenticated
  using (
    public.can_view_task(task_id)
    and public.can_write_workspace(public.task_workspace_id(task_id))
  )
  with check (
    public.can_view_task(task_id)
    and public.can_write_workspace(public.task_workspace_id(task_id))
  );

create policy checklists_delete_writer on public.checklists
  for delete to authenticated
  using (
    public.can_view_task(task_id)
    and public.can_write_workspace(public.task_workspace_id(task_id))
  );

-- Checklist Items
create policy checklist_items_select_member on public.checklist_items
  for select to authenticated
  using (
    exists (
      select 1 from public.checklists c
      where c.id = checklist_id
        and public.can_view_task(c.task_id)
    )
  );

create policy checklist_items_insert_writer on public.checklist_items
  for insert to authenticated
  with check (
    exists (
      select 1 from public.checklists c
      where c.id = checklist_id
        and public.can_view_task(c.task_id)
        and public.can_write_workspace(public.task_workspace_id(c.task_id))
    )
  );

create policy checklist_items_update_writer on public.checklist_items
  for update to authenticated
  using (
    exists (
      select 1 from public.checklists c
      where c.id = checklist_id
        and public.can_view_task(c.task_id)
        and public.can_write_workspace(public.task_workspace_id(c.task_id))
    )
  )
  with check (
    exists (
      select 1 from public.checklists c
      where c.id = checklist_id
        and public.can_view_task(c.task_id)
        and public.can_write_workspace(public.task_workspace_id(c.task_id))
    )
  );

create policy checklist_items_delete_writer on public.checklist_items
  for delete to authenticated
  using (
    exists (
      select 1 from public.checklists c
      where c.id = checklist_id
        and public.can_view_task(c.task_id)
        and public.can_write_workspace(public.task_workspace_id(c.task_id))
    )
  );

-- Checklist Templates
create policy checklist_templates_select_member on public.checklist_templates
  for select to authenticated
  using (workspace_id in (select public.current_workspace_ids()));

create policy checklist_templates_insert_writer on public.checklist_templates
  for insert to authenticated
  with check (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

create policy checklist_templates_update_writer on public.checklist_templates
  for update to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  )
  with check (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

create policy checklist_templates_delete_writer on public.checklist_templates
  for delete to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

-- Favorites (personal per user + workspace member)
create policy favorites_select_own on public.favorites
  for select to authenticated
  using (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

create policy favorites_insert_own on public.favorites
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

create policy favorites_update_own on public.favorites
  for update to authenticated
  using (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  )
  with check (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

create policy favorites_delete_own on public.favorites
  for delete to authenticated
  using (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

-- Recents (personal per user + workspace member)
create policy recents_select_own on public.recents
  for select to authenticated
  using (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

create policy recents_insert_own on public.recents
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

create policy recents_update_own on public.recents
  for update to authenticated
  using (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  )
  with check (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

create policy recents_delete_own on public.recents
  for delete to authenticated
  using (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

-- Sidebar Sections (personal per user + workspace member)
create policy sidebar_sections_select_own on public.sidebar_sections
  for select to authenticated
  using (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

create policy sidebar_sections_insert_own on public.sidebar_sections
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

create policy sidebar_sections_update_own on public.sidebar_sections
  for update to authenticated
  using (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  )
  with check (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

create policy sidebar_sections_delete_own on public.sidebar_sections
  for delete to authenticated
  using (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

-- Sidebar Section Items
create policy sidebar_section_items_select_own on public.sidebar_section_items
  for select to authenticated
  using (
    exists (
      select 1 from public.sidebar_sections ss
      where ss.id = section_id
        and ss.user_id = auth.uid()
        and ss.workspace_id in (select public.current_workspace_ids())
    )
  );

create policy sidebar_section_items_insert_own on public.sidebar_section_items
  for insert to authenticated
  with check (
    exists (
      select 1 from public.sidebar_sections ss
      where ss.id = section_id
        and ss.user_id = auth.uid()
        and ss.workspace_id in (select public.current_workspace_ids())
    )
  );

create policy sidebar_section_items_update_own on public.sidebar_section_items
  for update to authenticated
  using (
    exists (
      select 1 from public.sidebar_sections ss
      where ss.id = section_id
        and ss.user_id = auth.uid()
        and ss.workspace_id in (select public.current_workspace_ids())
    )
  )
  with check (
    exists (
      select 1 from public.sidebar_sections ss
      where ss.id = section_id
        and ss.user_id = auth.uid()
        and ss.workspace_id in (select public.current_workspace_ids())
    )
  );

create policy sidebar_section_items_delete_own on public.sidebar_section_items
  for delete to authenticated
  using (
    exists (
      select 1 from public.sidebar_sections ss
      where ss.id = section_id
        and ss.user_id = auth.uid()
        and ss.workspace_id in (select public.current_workspace_ids())
    )
  );

-- Final grants on all new tables
revoke all on table
  public.folders,
  public.custom_statuses,
  public.task_lists,
  public.tags,
  public.task_tags,
  public.task_watchers,
  public.checklists,
  public.checklist_items,
  public.checklist_templates,
  public.favorites,
  public.recents,
  public.sidebar_sections,
  public.sidebar_section_items
  from anon, authenticated;

grant select, insert, update, delete on table
  public.folders,
  public.custom_statuses,
  public.task_lists,
  public.tags,
  public.task_tags,
  public.task_watchers,
  public.checklists,
  public.checklist_items,
  public.checklist_templates,
  public.favorites,
  public.recents,
  public.sidebar_sections,
  public.sidebar_section_items
  to authenticated;
