-- 0001_schema.sql
-- Normalized hosted-Supabase schema for the ClickUp clone.
-- UI data is camelCase; TS mapping functions should translate to snake_case columns here.
--
-- Enums are stored as constrained text so they are easy to extend:
--   tasks.status / subtasks.status: todo | in_progress | completed
--     UI mapping: "To do" -> todo, "In Progress" -> in_progress, "Completed" -> completed
--   tasks.priority / subtasks.priority: urgent | high | normal | low | ''
--     UI mapping: "Urgent"/"High"/"Normal"/"Low" -> lowercase, TaskPriority.none ("") -> ''
--   time_estimate_minutes is a DURATION IN MINUTES, not a timestamp. Convert the UI's
--   `timeEstimate: Date | null` to total minutes (hours * 60 + minutes) before INSERT and
--   back to a Date/duration after SELECT. Same representation for tasks and subtasks.
--   workspace_members.id is caller-opaque; membership identity is (workspace_id, user_id).

-- pgcrypto supplies gen_random_bytes() for invitation tokens. On Supabase the
-- extensions schema normally exists; otherwise install into the current schema.
-- The resolved schema is made visible while this transaction parses column
-- defaults (default expressions bind to a concrete function at DDL time).
do $$
declare
  v_ext_schema text;
begin
  if exists (select 1 from pg_namespace where nspname = 'extensions') then
    execute 'create extension if not exists pgcrypto with schema extensions';
  else
    execute 'create extension if not exists pgcrypto';
  end if;

  select n.nspname
  into v_ext_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto';

  if v_ext_schema is null then
    raise exception 'pgcrypto extension could not be resolved';
  end if;

  perform set_config('search_path', 'public, ' || quote_ident(v_ext_schema), true);
end $$;

-- ---------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  active_workspace_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_email_normalized check (
    email is null
    or (
      email = lower(email)
      and btrim(email) = email
      and char_length(email) between 3 and 320
    )
  ),
  constraint profiles_full_name_length check (full_name is null or char_length(full_name) <= 200),
  constraint profiles_avatar_url_length check (avatar_url is null or char_length(avatar_url) <= 2000)
);

comment on table public.profiles is
  'One row per auth user. DIRECT SELECT is limited to the signed-in user''s own row; use public.list_workspace_profiles(uuid) for co-member names/emails.';

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workspaces_name_not_blank check (btrim(name) <> '' and char_length(name) <= 200),
  constraint workspaces_description_length check (description is null or char_length(description) <= 2000)
);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('ADMIN', 'MEMBER', 'GUEST')),
  joined_at timestamptz not null default now(),
  constraint workspace_members_unique_member unique (workspace_id, user_id)
);

comment on column public.workspace_members.id is
  'Opaque membership id for client update/delete operations; identity is still unique(workspace_id, user_id).';

create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  description text,
  is_private boolean not null default false,
  icon_active_color text,
  icon_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint spaces_name_not_blank check (btrim(name) <> '' and char_length(name) <= 200),
  constraint spaces_description_length check (description is null or char_length(description) <= 2000),
  constraint spaces_icon_active_color_length check (icon_active_color is null or char_length(icon_active_color) <= 100),
  constraint spaces_icon_name_length check (icon_name is null or char_length(icon_name) <= 100)
);

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  name text not null,
  is_private boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lists_name_not_blank check (btrim(name) <> '' and char_length(name) <= 200)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  creator_id uuid references auth.users(id) on delete set null,
  task_name text not null,
  details text,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'completed')),
  priority text not null default '' check (priority in ('urgent', 'high', 'normal', 'low', '')),
  due_date timestamptz,
  time_estimate_minutes integer check (time_estimate_minutes is null or time_estimate_minutes >= 0),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_task_name_not_blank check (btrim(task_name) <> '' and char_length(task_name) <= 500),
  constraint tasks_details_length check (details is null or char_length(details) <= 20000)
);

comment on column public.tasks.status is
  'todo | in_progress | completed. UI: "To do" -> todo, "In Progress" -> in_progress, "Completed" -> completed.';
comment on column public.tasks.priority is
  'urgent | high | normal | low | '''' (empty string = UI TaskPriority.none).';
comment on column public.tasks.time_estimate_minutes is
  'Duration in minutes, not a timestamp. Convert UI timeEstimate (Date | null) to total minutes before INSERT and back after SELECT.';

create table public.subtasks (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  name text not null,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'completed')),
  priority text not null default '' check (priority in ('urgent', 'high', 'normal', 'low', '')),
  details text,
  due_date timestamptz,
  time_estimate_minutes integer check (time_estimate_minutes is null or time_estimate_minutes >= 0),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subtasks_name_not_blank check (btrim(name) <> '' and char_length(name) <= 500),
  constraint subtasks_details_length check (details is null or char_length(details) <= 20000)
);

comment on table public.subtasks is
  'status/priority/time_estimate_minutes mirror public.tasks. task_id is immutable (column grants).';

create table public.task_assignees (
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint task_assignees_unique unique (task_id, user_id)
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,
  role text not null check (role in ('ADMIN', 'MEMBER', 'GUEST')),
  invited_by uuid references auth.users(id) on delete set null,
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  status text not null default 'PENDING' check (status in ('PENDING', 'ACCEPTED', 'CANCELLED', 'EXPIRED')),
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invitations_email_normalized check (
    email = lower(email)
    and btrim(email) = email
    and char_length(email) between 3 and 320
  ),
  constraint invitations_token_length check (char_length(token) between 32 and 128)
);

-- profiles.active_workspace_id can only reference an existing workspace.
alter table public.profiles
  add constraint profiles_active_workspace_id_fkey
  foreign key (active_workspace_id) references public.workspaces(id) on delete set null;

-- ---------------------------------------------------------------
-- Indexes (FKs, lookups, and RLS membership columns)
-- ---------------------------------------------------------------
create index profiles_email_idx on public.profiles (email);
create index profiles_active_workspace_id_idx on public.profiles (active_workspace_id);
create index workspaces_created_by_idx on public.workspaces (created_by);
create index workspace_members_user_id_idx on public.workspace_members (user_id);
create index workspace_members_workspace_role_idx on public.workspace_members (workspace_id, role);
create index spaces_workspace_id_idx on public.spaces (workspace_id);
create index lists_space_id_idx on public.lists (space_id);
create index tasks_list_id_idx on public.tasks (list_id);
create index tasks_creator_id_idx on public.tasks (creator_id);
create index tasks_status_idx on public.tasks (status);
create index tasks_priority_idx on public.tasks (priority);
create index tasks_due_date_idx on public.tasks (due_date);
create index tasks_list_position_idx on public.tasks (list_id, position);
create index subtasks_task_id_idx on public.subtasks (task_id);
create index subtasks_status_idx on public.subtasks (status);
create index subtasks_task_position_idx on public.subtasks (task_id, position);
create index task_assignees_user_id_idx on public.task_assignees (user_id);
create index invitations_workspace_id_idx on public.invitations (workspace_id);
create index invitations_email_status_idx on public.invitations (email, status);
create index invitations_status_idx on public.invitations (status);

-- ---------------------------------------------------------------
-- Shared trigger functions
-- ---------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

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

-- RLS cannot compare OLD and NEW in WITH CHECK; this trigger hardens the
-- caller-opaque id and the membership identity for every UPDATE path.
create or replace function public.protect_workspace_membership_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id <> old.id or new.workspace_id <> old.workspace_id or new.user_id <> old.user_id then
    raise exception 'workspace membership id, workspace_id, and user_id are immutable';
  end if;
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger workspaces_set_updated_at before update on public.workspaces
  for each row execute function public.set_updated_at();
create trigger spaces_set_updated_at before update on public.spaces
  for each row execute function public.set_updated_at();
create trigger lists_set_updated_at before update on public.lists
  for each row execute function public.set_updated_at();
create trigger tasks_set_updated_at before update on public.tasks
  for each row execute function public.set_updated_at();
create trigger subtasks_set_updated_at before update on public.subtasks
  for each row execute function public.set_updated_at();
create trigger invitations_set_updated_at before update on public.invitations
  for each row execute function public.set_updated_at();

create trigger workspace_members_last_admin_delete before delete on public.workspace_members
  for each row execute function public.prevent_removal_of_last_workspace_admin();
create trigger workspace_members_last_admin_update before update of role, workspace_id on public.workspace_members
  for each row execute function public.prevent_removal_of_last_workspace_admin();
create trigger workspace_members_identity before update on public.workspace_members
  for each row execute function public.protect_workspace_membership_identity();

-- Trigger functions are invoked by the table owner, not by clients.
revoke all on function public.set_updated_at() from public, anon, authenticated;
grant execute on function public.set_updated_at() to postgres;
revoke all on function public.prevent_removal_of_last_workspace_admin() from public, anon, authenticated;
grant execute on function public.prevent_removal_of_last_workspace_admin() to postgres;
revoke all on function public.protect_workspace_membership_identity() from public, anon, authenticated;
grant execute on function public.protect_workspace_membership_identity() to postgres;

-- Grants skeleton: no client grants until RLS policies exist (0002).
grant usage on schema public to authenticated;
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
