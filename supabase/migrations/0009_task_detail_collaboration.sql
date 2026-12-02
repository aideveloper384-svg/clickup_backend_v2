-- 0009_task_detail_collaboration.sql
-- Task detail: dependencies, comments, activity, custom fields, and private
-- Supabase Storage attachments. Workspace-scoped RLS. No USING (true) /
-- WITH CHECK (true). Realtime is Supabase postgres changes, not a socket server.

alter table public.workspaces
  add column if not exists plan text not null default 'free';

alter table public.workspaces drop constraint if exists workspaces_plan_check;
alter table public.workspaces
  add constraint workspaces_plan_check
  check (plan in ('free', 'unlimited', 'business', 'enterprise'));

alter table public.tasks
  add column if not exists cover_storage_path text,
  add column if not exists detail_layout text not null default 'default';

alter table public.tasks drop constraint if exists tasks_detail_layout_check;
alter table public.tasks
  add constraint tasks_detail_layout_check
  check (detail_layout in ('default', 'focus', 'sidebar'));

alter table public.tasks drop constraint if exists tasks_cover_path_length;
alter table public.tasks
  add constraint tasks_cover_path_length
  check (cover_storage_path is null or char_length(cover_storage_path) <= 500);

-- ---------------------------------------------------------------
-- Dependencies
-- ---------------------------------------------------------------
create table if not exists public.task_dependencies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source_task_id uuid not null references public.tasks(id) on delete cascade,
  target_task_id uuid references public.tasks(id) on delete cascade,
  doc_ref text,
  relation_type text not null check (relation_type in ('blocking', 'waiting_on', 'linked', 'linked_doc')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint task_dependencies_target_shape check (
    (
      relation_type = 'linked_doc'
      and target_task_id is null
      and doc_ref is not null
      and btrim(doc_ref) <> ''
      and char_length(doc_ref) <= 200
    )
    or (
      relation_type <> 'linked_doc'
      and target_task_id is not null
      and doc_ref is null
      and target_task_id <> source_task_id
    )
  )
);

create unique index if not exists task_dependencies_task_unique
  on public.task_dependencies (source_task_id, target_task_id, relation_type)
  where target_task_id is not null;

create unique index if not exists task_dependencies_doc_unique
  on public.task_dependencies (source_task_id, doc_ref, relation_type)
  where doc_ref is not null;

create index if not exists task_dependencies_workspace_idx
  on public.task_dependencies (workspace_id, source_task_id);

create or replace function public.prevent_dependency_cycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from uuid;
  v_to uuid;
  v_source_ws uuid;
  v_target_ws uuid;
begin
  v_source_ws := public.task_workspace_id(new.source_task_id);
  if v_source_ws is null or v_source_ws is distinct from new.workspace_id then
    raise exception 'Dependency workspace mismatch';
  end if;

  if new.target_task_id is not null then
    v_target_ws := public.task_workspace_id(new.target_task_id);
    if v_target_ws is null or v_target_ws is distinct from new.workspace_id then
      raise exception 'Dependency target is in another workspace';
    end if;
  end if;

  if new.relation_type not in ('blocking', 'waiting_on') or new.target_task_id is null then
    return new;
  end if;

  if new.relation_type = 'blocking' then
    v_from := new.source_task_id;
    v_to := new.target_task_id;
  else
    v_from := new.target_task_id;
    v_to := new.source_task_id;
  end if;

  if v_from = v_to then
    raise exception 'Circular task dependency';
  end if;

  if exists (
    with recursive walk(node, depth) as (
      select v_to, 0
      union all
      select
        case
          when d.relation_type = 'blocking' then d.target_task_id
          else d.source_task_id
        end,
        walk.depth + 1
      from walk
      join public.task_dependencies d
        on d.relation_type in ('blocking', 'waiting_on')
       and d.id is distinct from new.id
       and (
         (d.relation_type = 'blocking' and d.source_task_id = walk.node)
         or (d.relation_type = 'waiting_on' and d.target_task_id = walk.node)
       )
      where walk.depth < 64
    )
    select 1 from walk where node = v_from and depth > 0
  ) then
    raise exception 'Circular task dependency';
  end if;

  return new;
end;
$$;

drop trigger if exists task_dependencies_prevent_cycle on public.task_dependencies;
create trigger task_dependencies_prevent_cycle
  before insert or update on public.task_dependencies
  for each row execute function public.prevent_dependency_cycle();

create or replace function public.remap_related_task_dates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delta interval;
begin
  if pg_catalog.pg_trigger_depth() > 1 then
    return null;
  end if;

  if tg_op = 'UPDATE'
     and new.due_date is not distinct from old.due_date
     and new.start_date is not distinct from old.start_date
     and new.parent_task_id is not distinct from old.parent_task_id then
    return null;
  end if;

  if tg_op = 'UPDATE'
     and new.due_date is not null
     and old.due_date is not null
     and new.due_date < old.due_date then
    update public.tasks child
       set due_date = new.due_date,
           start_date = case
             when child.start_date is not null and child.start_date > new.due_date then new.due_date
             else child.start_date
           end
     where child.parent_task_id = new.id
       and child.due_date is not null
       and child.due_date > new.due_date;
  end if;

  if new.parent_task_id is not null and new.due_date is not null then
    update public.tasks parent
       set due_date = new.due_date
     where parent.id = new.parent_task_id
       and (parent.due_date is null or parent.due_date < new.due_date);
  end if;

  if tg_op = 'UPDATE'
     and old.due_date is not null
     and new.due_date is not null
     and new.due_date <> old.due_date then
    v_delta := new.due_date - old.due_date;
    update public.tasks waiting
       set start_date = case
             when waiting.start_date is null then null
             else waiting.start_date + v_delta
           end,
           due_date = case
             when waiting.due_date is null then null
             else waiting.due_date + v_delta
           end
     where waiting.id in (
       select case
         when d.relation_type = 'blocking' then d.target_task_id
         else d.source_task_id
       end
       from public.task_dependencies d
       where d.relation_type in ('blocking', 'waiting_on')
         and (
           (d.relation_type = 'blocking' and d.source_task_id = new.id)
           or (d.relation_type = 'waiting_on' and d.target_task_id = new.id)
         )
     );
  end if;

  return null;
end;
$$;

drop trigger if exists tasks_remap_related_dates on public.tasks;
create trigger tasks_remap_related_dates
  after insert or update of due_date, start_date, parent_task_id on public.tasks
  for each row execute function public.remap_related_task_dates();

-- ---------------------------------------------------------------
-- Comments, reactions, activity
-- ---------------------------------------------------------------
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  parent_comment_id uuid references public.comments(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body_html text not null default '',
  body_text text not null default '',
  assignee_id uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  scheduled_send_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint comments_body_length check (char_length(body_html) <= 20000 and char_length(body_text) <= 10000)
);

create index if not exists comments_task_idx on public.comments (task_id, created_at);
create index if not exists comments_parent_idx on public.comments (parent_comment_id);

create trigger comments_set_updated_at before update on public.comments
  for each row execute function public.set_updated_at();

create table if not exists public.comment_reactions (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.comments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  constraint comment_reactions_emoji_length check (char_length(emoji) between 1 and 16),
  constraint comment_reactions_unique unique (comment_id, user_id, emoji)
);

create index if not exists comment_reactions_comment_idx on public.comment_reactions (comment_id);

create table if not exists public.task_activity (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint task_activity_action_length check (char_length(action) between 1 and 80)
);

create index if not exists task_activity_task_idx on public.task_activity (task_id, created_at);

create or replace function public.workspace_has_entitlement(p_workspace_id uuid, p_feature text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_feature = 'scheduled_comments' then coalesce(
      (
        select w.plan in ('unlimited', 'business', 'enterprise')
        from public.workspaces w
        where w.id = p_workspace_id
      ),
      false
    )
    else false
  end;
$$;

create or replace function public.sanitize_rich_text(p_html text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := coalesce(p_html, '');
  n text;
  i integer := 0;
begin
  loop
    i := i + 1;
    n := v;
    n := pg_catalog.regexp_replace(
      n,
      '<\s*(script|style|iframe|object|embed|svg|link|meta|form)\b[^>]*>.*?<\s*/\s*\1\s*>',
      '',
      'gin'
    );
    n := pg_catalog.regexp_replace(
      n,
      '<\s*(script|style|iframe|object|embed|svg|link|meta|form)\b[^>]*/?\s*>',
      '',
      'gi'
    );
    n := pg_catalog.regexp_replace(
      n,
      '\son[a-zA-Z0-9]+\s*=\s*("[^"]*"|''[^'']*''|[^\s>]+)',
      '',
      'gi'
    );
    n := pg_catalog.regexp_replace(
      n,
      '\s(href|src)\s*=\s*(''[^'']*(javascript|data)\s*:[^'']*''|"[^"]*(javascript|data)\s*:[^"]*")',
      '',
      'gi'
    );
    exit when n = v or i > 5;
    v := n;
  end loop;
  return v;
end;
$$;

create or replace function public.prepare_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent_task uuid;
begin
  if public.task_workspace_id(new.task_id) is distinct from new.workspace_id then
    raise exception 'Comment workspace mismatch';
  end if;

  if tg_op = 'INSERT' and new.author_id is distinct from auth.uid() then
    raise exception 'Comment author must be the current user';
  end if;

  if tg_op = 'UPDATE' and new.author_id is distinct from old.author_id then
    raise exception 'Comment author cannot change';
  end if;

  if new.parent_comment_id is not null then
    select c.task_id into v_parent_task
    from public.comments c
    where c.id = new.parent_comment_id;
    if v_parent_task is null or v_parent_task <> new.task_id then
      raise exception 'Reply must stay on the same task';
    end if;
  end if;

  if new.scheduled_send_at is not null
     and not public.workspace_has_entitlement(new.workspace_id, 'scheduled_comments') then
    raise exception 'Scheduled comments require an Unlimited plan or higher';
  end if;

  new.body_html := public.sanitize_rich_text(new.body_html);
  new.body_text := pg_catalog.left(
    pg_catalog.btrim(pg_catalog.regexp_replace(new.body_html, '<[^>]+>', ' ', 'g')),
    10000
  );
  if pg_catalog.btrim(new.body_text) = '' then
    raise exception 'Comment is empty';
  end if;

  if new.scheduled_send_at is null then
    new.sent_at := coalesce(new.sent_at, pg_catalog.now());
  end if;

  return new;
end;
$$;

drop trigger if exists comments_prepare on public.comments;
create trigger comments_prepare
  before insert or update of body_html, body_text, parent_comment_id, author_id,
    workspace_id, task_id, scheduled_send_at, sent_at, assignee_id, resolved_at, deleted_at
  on public.comments
  for each row execute function public.prepare_comment();

create or replace function public.dispatch_due_scheduled_comments()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
begin
  if auth.uid() is null then
    return 0;
  end if;

  update public.comments c
     set sent_at = pg_catalog.now()
   where c.sent_at is null
     and c.scheduled_send_at is not null
     and c.scheduled_send_at <= pg_catalog.now()
     and c.deleted_at is null
     and c.workspace_id in (select public.current_workspace_ids());

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.can_view_comment(p_comment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.comments c
    where c.id = p_comment_id
      and c.deleted_at is null
      and public.can_view_task(c.task_id)
      and (
        c.scheduled_send_at is null
        or c.sent_at is not null
        or c.author_id = auth.uid()
      )
  );
$$;

-- ---------------------------------------------------------------
-- Custom fields
-- ---------------------------------------------------------------
create table if not exists public.custom_field_definitions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  space_id uuid references public.spaces(id) on delete cascade,
  list_id uuid references public.lists(id) on delete cascade,
  task_type text,
  name text not null,
  field_type text not null check (field_type in (
    'text', 'long_text', 'number', 'money', 'dropdown', 'labels', 'date', 'checkbox',
    'people', 'email', 'phone', 'website', 'location', 'rating', 'progress_manual',
    'progress_auto', 'files', 'voting', 'signature', 'relationship', 'tasks',
    'formula', 'rollup'
  )),
  config jsonb not null default '{}'::jsonb,
  position integer not null default 0,
  is_pinned boolean not null default false,
  is_required boolean not null default false,
  hide_from_guests boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint custom_field_definitions_name_length check (btrim(name) <> '' and char_length(name) <= 80),
  constraint custom_field_definitions_task_type_length check (task_type is null or char_length(task_type) <= 40)
);

create index if not exists custom_field_definitions_workspace_idx
  on public.custom_field_definitions (workspace_id, position);

create trigger custom_field_definitions_set_updated_at
  before update on public.custom_field_definitions
  for each row execute function public.set_updated_at();

create or replace function public.prepare_custom_field()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space_ws uuid;
  v_list_ws uuid;
  v_expression text;
begin
  if new.space_id is not null then
    select s.workspace_id into v_space_ws
    from public.spaces s
    where s.id = new.space_id;
    if v_space_ws is null or v_space_ws <> new.workspace_id then
      raise exception 'Custom field space is outside the workspace';
    end if;
  end if;

  if new.list_id is not null then
    select s.workspace_id into v_list_ws
    from public.lists l
    join public.spaces s on s.id = l.space_id
    where l.id = new.list_id;
    if v_list_ws is null or v_list_ws <> new.workspace_id then
      raise exception 'Custom field list is outside the workspace';
    end if;
  end if;

  if new.field_type = 'formula' then
    v_expression := lower(coalesce(new.config->>'expression', ''));
    if v_expression ~ '(\meval\M|\mfunction\M|\mconstructor\M|javascript:|;)' then
      raise exception 'Invalid formula';
    end if;
    if position('{' || lower(pg_catalog.btrim(new.name)) || '}' in v_expression) > 0 then
      raise exception 'Circular formula';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists custom_field_definitions_prepare on public.custom_field_definitions;
create trigger custom_field_definitions_prepare
  before insert or update on public.custom_field_definitions
  for each row execute function public.prepare_custom_field();

create table if not exists public.custom_field_options (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.custom_field_definitions(id) on delete cascade,
  label text not null,
  color text not null default '#656f7d',
  position integer not null default 0,
  constraint custom_field_options_label_length check (btrim(label) <> '' and char_length(label) <= 80)
);

create index if not exists custom_field_options_field_idx
  on public.custom_field_options (field_id, position);

create table if not exists public.custom_field_values (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.custom_field_definitions(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  value jsonb not null default 'null'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint custom_field_values_unique unique (field_id, task_id)
);

create index if not exists custom_field_values_task_idx on public.custom_field_values (task_id);

-- ---------------------------------------------------------------
-- Attachments, versions, proofing
-- ---------------------------------------------------------------
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null,
  version integer not null default 1,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint attachments_size_check check (size_bytes > 0 and size_bytes <= 26214400),
  constraint attachments_name_length check (char_length(file_name) between 1 and 180),
  constraint attachments_path_length check (char_length(storage_path) between 1 and 500),
  constraint attachments_mime_length check (char_length(mime_type) between 1 and 120),
  constraint attachments_version_check check (version >= 1)
);

create index if not exists attachments_task_idx on public.attachments (task_id, created_at);
create unique index if not exists attachments_task_name_unique
  on public.attachments (task_id, file_name);

create trigger attachments_set_updated_at before update on public.attachments
  for each row execute function public.set_updated_at();

create table if not exists public.attachment_versions (
  id uuid primary key default gen_random_uuid(),
  attachment_id uuid not null references public.attachments(id) on delete cascade,
  storage_path text not null,
  version integer not null,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint attachment_versions_unique unique (attachment_id, version)
);

create index if not exists attachment_versions_attachment_idx
  on public.attachment_versions (attachment_id, version);

create table if not exists public.proofing_annotations (
  id uuid primary key default gen_random_uuid(),
  attachment_id uuid not null references public.attachments(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  page_number integer not null default 1,
  x_pct numeric not null,
  y_pct numeric not null,
  body text not null,
  created_at timestamptz not null default now(),
  constraint proofing_annotations_page_check check (page_number >= 1),
  constraint proofing_annotations_position_check check (
    x_pct >= 0 and x_pct <= 100 and y_pct >= 0 and y_pct <= 100
  ),
  constraint proofing_annotations_body_length check (btrim(body) <> '' and char_length(body) <= 2000)
);

create index if not exists proofing_annotations_attachment_idx
  on public.proofing_annotations (attachment_id, created_at);

create or replace function public.prepare_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  v_ws := public.task_workspace_id(new.task_id);
  if v_ws is null or v_ws is distinct from new.workspace_id then
    raise exception 'Attachment workspace mismatch';
  end if;
  if split_part(new.storage_path, '/', 1) is distinct from new.workspace_id::text
     or split_part(new.storage_path, '/', 2) is distinct from new.task_id::text then
    raise exception 'Attachment path must stay inside the task folder';
  end if;
  if new.mime_type !~* '^(image/(png|jpeg|gif|webp)|application/pdf|video/(mp4|webm|quicktime)|text/(plain|markdown|css|javascript|csv|xml|x-python|x-typescript|x-java-source)|application/(json|xml|typescript))$' then
    raise exception 'This file type is not allowed';
  end if;
  return new;
end;
$$;

drop trigger if exists attachments_prepare on public.attachments;
create trigger attachments_prepare
  before insert or update on public.attachments
  for each row execute function public.prepare_attachment();

-- ---------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------
create or replace function public.log_collaboration_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task uuid;
  v_ws uuid;
  v_row jsonb;
begin
  if tg_table_name = 'comments' then
    v_task := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
    v_ws := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  elsif tg_table_name = 'task_dependencies' then
    v_task := case when tg_op = 'DELETE' then old.source_task_id else new.source_task_id end;
    v_ws := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  elsif tg_table_name = 'custom_field_values' then
    v_task := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
    v_ws := public.task_workspace_id(v_task);
  elsif tg_table_name = 'attachments' then
    v_task := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
    v_ws := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  else
    return null;
  end if;

  if v_task is null or v_ws is null then
    return null;
  end if;

  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  insert into public.task_activity (workspace_id, task_id, actor_id, action, payload)
  values (
    v_ws,
    v_task,
    auth.uid(),
    tg_table_name || '.' || lower(tg_op),
    jsonb_build_object('id', v_row -> 'id', 'summary', coalesce(v_row -> 'body_text', v_row -> 'file_name', v_row -> 'relation_type'))
  );
  return null;
end;
$$;

drop trigger if exists comments_log_activity on public.comments;
create trigger comments_log_activity
  after insert or update or delete on public.comments
  for each row execute function public.log_collaboration_activity();

drop trigger if exists task_dependencies_log_activity on public.task_dependencies;
create trigger task_dependencies_log_activity
  after insert or delete on public.task_dependencies
  for each row execute function public.log_collaboration_activity();

drop trigger if exists custom_field_values_log_activity on public.custom_field_values;
create trigger custom_field_values_log_activity
  after insert or update or delete on public.custom_field_values
  for each row execute function public.log_collaboration_activity();

drop trigger if exists attachments_log_activity on public.attachments;
create trigger attachments_log_activity
  after insert or delete on public.attachments
  for each row execute function public.log_collaboration_activity();

-- ---------------------------------------------------------------
-- Storage object helpers (private bucket, membership + task visibility)
-- ---------------------------------------------------------------
create or replace function public.can_read_attachment_object(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ws text;
  v_task text;
begin
  if p_name is null or auth.uid() is null then
    return false;
  end if;
  v_ws := split_part(p_name, '/', 1);
  v_task := split_part(p_name, '/', 2);
  if v_ws !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    return false;
  end if;
  if v_task !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    return false;
  end if;
  if public.current_workspace_role(v_ws::uuid) is null then
    return false;
  end if;
  return public.can_view_task(v_task::uuid);
end;
$$;

create or replace function public.can_write_attachment_object(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ws text;
begin
  if not public.can_read_attachment_object(p_name) then
    return false;
  end if;
  v_ws := split_part(p_name, '/', 1);
  return public.can_write_workspace(v_ws::uuid);
end;
$$;

revoke all on function public.prevent_dependency_cycle() from public, anon, authenticated;
revoke all on function public.remap_related_task_dates() from public, anon, authenticated;
revoke all on function public.workspace_has_entitlement(uuid, text) from public, anon, authenticated;
revoke all on function public.sanitize_rich_text(text) from public, anon, authenticated;
revoke all on function public.prepare_comment() from public, anon, authenticated;
revoke all on function public.dispatch_due_scheduled_comments() from public, anon, authenticated;
revoke all on function public.can_view_comment(uuid) from public, anon, authenticated;
revoke all on function public.prepare_custom_field() from public, anon, authenticated;
revoke all on function public.prepare_attachment() from public, anon, authenticated;
revoke all on function public.log_collaboration_activity() from public, anon, authenticated;
revoke all on function public.can_read_attachment_object(text) from public, anon, authenticated;
revoke all on function public.can_write_attachment_object(text) from public, anon, authenticated;

grant execute on function public.workspace_has_entitlement(uuid, text) to authenticated;
grant execute on function public.dispatch_due_scheduled_comments() to authenticated;
grant execute on function public.can_view_comment(uuid) to authenticated;
grant execute on function public.can_read_attachment_object(text) to authenticated;
grant execute on function public.can_write_attachment_object(text) to authenticated;

-- ---------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------
alter table public.task_dependencies enable row level security;
alter table public.comments enable row level security;
alter table public.comment_reactions enable row level security;
alter table public.task_activity enable row level security;
alter table public.custom_field_definitions enable row level security;
alter table public.custom_field_options enable row level security;
alter table public.custom_field_values enable row level security;
alter table public.attachments enable row level security;
alter table public.attachment_versions enable row level security;
alter table public.proofing_annotations enable row level security;

drop policy if exists task_dependencies_select on public.task_dependencies;
create policy task_dependencies_select on public.task_dependencies
  for select to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and public.can_view_task(source_task_id)
    and (target_task_id is null or public.can_view_task(target_task_id))
  );

drop policy if exists task_dependencies_insert on public.task_dependencies;
create policy task_dependencies_insert on public.task_dependencies
  for insert to authenticated
  with check (
    public.can_write_workspace(workspace_id)
    and created_by = auth.uid()
    and public.can_view_task(source_task_id)
    and (target_task_id is null or public.can_view_task(target_task_id))
  );

drop policy if exists task_dependencies_delete on public.task_dependencies;
create policy task_dependencies_delete on public.task_dependencies
  for delete to authenticated
  using (
    public.can_write_workspace(workspace_id)
    and public.can_view_task(source_task_id)
  );

drop policy if exists comments_select on public.comments;
create policy comments_select on public.comments
  for select to authenticated
  using (
    deleted_at is null
    and public.can_view_task(task_id)
    and (
      scheduled_send_at is null
      or sent_at is not null
      or author_id = auth.uid()
    )
  );

drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments
  for insert to authenticated
  with check (
    public.can_write_workspace(workspace_id)
    and author_id = auth.uid()
    and public.can_view_task(task_id)
  );

drop policy if exists comments_update on public.comments;
create policy comments_update on public.comments
  for update to authenticated
  using (
    public.can_view_task(task_id)
    and (
      author_id = auth.uid()
      or assignee_id = auth.uid()
      or public.is_workspace_admin(workspace_id)
    )
  )
  with check (
    public.can_view_task(task_id)
    and (
      author_id = auth.uid()
      or assignee_id = auth.uid()
      or public.is_workspace_admin(workspace_id)
    )
  );

drop policy if exists comments_delete on public.comments;
create policy comments_delete on public.comments
  for delete to authenticated
  using (
    public.can_view_task(task_id)
    and (author_id = auth.uid() or public.is_workspace_admin(workspace_id))
  );

drop policy if exists comment_reactions_select on public.comment_reactions;
create policy comment_reactions_select on public.comment_reactions
  for select to authenticated
  using (public.can_view_comment(comment_id));

drop policy if exists comment_reactions_insert on public.comment_reactions;
create policy comment_reactions_insert on public.comment_reactions
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.can_view_comment(comment_id)
    and exists (
      select 1
      from public.comments c
      where c.id = comment_id
        and public.can_write_workspace(c.workspace_id)
    )
  );

drop policy if exists comment_reactions_delete on public.comment_reactions;
create policy comment_reactions_delete on public.comment_reactions
  for delete to authenticated
  using (user_id = auth.uid() and public.can_view_comment(comment_id));

drop policy if exists task_activity_select on public.task_activity;
create policy task_activity_select on public.task_activity
  for select to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and public.can_view_task(task_id)
  );

drop policy if exists task_activity_insert on public.task_activity;
create policy task_activity_insert on public.task_activity
  for insert to authenticated
  with check (
    actor_id = auth.uid()
    and public.can_write_workspace(workspace_id)
    and public.can_view_task(task_id)
  );

drop policy if exists custom_field_definitions_select on public.custom_field_definitions;
create policy custom_field_definitions_select on public.custom_field_definitions
  for select to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and (
      hide_from_guests = false
      or public.current_workspace_role(workspace_id) in ('ADMIN', 'MEMBER')
    )
  );

drop policy if exists custom_field_definitions_write on public.custom_field_definitions;
create policy custom_field_definitions_write on public.custom_field_definitions
  for insert to authenticated
  with check (public.can_write_workspace(workspace_id));

drop policy if exists custom_field_definitions_update on public.custom_field_definitions;
create policy custom_field_definitions_update on public.custom_field_definitions
  for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (public.can_write_workspace(workspace_id));

drop policy if exists custom_field_definitions_delete on public.custom_field_definitions;
create policy custom_field_definitions_delete on public.custom_field_definitions
  for delete to authenticated
  using (public.can_write_workspace(workspace_id));

drop policy if exists custom_field_options_select on public.custom_field_options;
create policy custom_field_options_select on public.custom_field_options
  for select to authenticated
  using (
    exists (
      select 1
      from public.custom_field_definitions d
      where d.id = field_id
        and d.workspace_id in (select public.current_workspace_ids())
        and (
          d.hide_from_guests = false
          or public.current_workspace_role(d.workspace_id) in ('ADMIN', 'MEMBER')
        )
    )
  );

drop policy if exists custom_field_options_write on public.custom_field_options;
create policy custom_field_options_write on public.custom_field_options
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.custom_field_definitions d
      where d.id = field_id
        and public.can_write_workspace(d.workspace_id)
    )
  );

drop policy if exists custom_field_options_update on public.custom_field_options;
create policy custom_field_options_update on public.custom_field_options
  for update to authenticated
  using (
    exists (
      select 1 from public.custom_field_definitions d
      where d.id = field_id and public.can_write_workspace(d.workspace_id)
    )
  )
  with check (
    exists (
      select 1 from public.custom_field_definitions d
      where d.id = field_id and public.can_write_workspace(d.workspace_id)
    )
  );

drop policy if exists custom_field_options_delete on public.custom_field_options;
create policy custom_field_options_delete on public.custom_field_options
  for delete to authenticated
  using (
    exists (
      select 1 from public.custom_field_definitions d
      where d.id = field_id and public.can_write_workspace(d.workspace_id)
    )
  );

drop policy if exists custom_field_values_select on public.custom_field_values;
create policy custom_field_values_select on public.custom_field_values
  for select to authenticated
  using (
    public.can_view_task(task_id)
    and exists (
      select 1
      from public.custom_field_definitions d
      where d.id = field_id
        and (
          d.hide_from_guests = false
          or public.current_workspace_role(d.workspace_id) in ('ADMIN', 'MEMBER')
        )
    )
  );

drop policy if exists custom_field_values_insert on public.custom_field_values;
create policy custom_field_values_insert on public.custom_field_values
  for insert to authenticated
  with check (
    public.can_view_task(task_id)
    and exists (
      select 1
      from public.custom_field_definitions d
      where d.id = field_id
        and public.can_write_workspace(d.workspace_id)
    )
  );

drop policy if exists custom_field_values_update on public.custom_field_values;
create policy custom_field_values_update on public.custom_field_values
  for update to authenticated
  using (
    public.can_view_task(task_id)
    and exists (
      select 1 from public.custom_field_definitions d
      where d.id = field_id and public.can_write_workspace(d.workspace_id)
    )
  )
  with check (
    public.can_view_task(task_id)
    and exists (
      select 1 from public.custom_field_definitions d
      where d.id = field_id and public.can_write_workspace(d.workspace_id)
    )
  );

drop policy if exists custom_field_values_delete on public.custom_field_values;
create policy custom_field_values_delete on public.custom_field_values
  for delete to authenticated
  using (
    public.can_view_task(task_id)
    and exists (
      select 1 from public.custom_field_definitions d
      where d.id = field_id and public.can_write_workspace(d.workspace_id)
    )
  );

drop policy if exists attachments_select on public.attachments;
create policy attachments_select on public.attachments
  for select to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and public.can_view_task(task_id)
  );

drop policy if exists attachments_insert on public.attachments;
create policy attachments_insert on public.attachments
  for insert to authenticated
  with check (
    public.can_write_workspace(workspace_id)
    and uploaded_by = auth.uid()
    and public.can_view_task(task_id)
  );

drop policy if exists attachments_update on public.attachments;
create policy attachments_update on public.attachments
  for update to authenticated
  using (public.can_write_workspace(workspace_id) and public.can_view_task(task_id))
  with check (public.can_write_workspace(workspace_id) and public.can_view_task(task_id));

drop policy if exists attachments_delete on public.attachments;
create policy attachments_delete on public.attachments
  for delete to authenticated
  using (public.can_write_workspace(workspace_id) and public.can_view_task(task_id));

drop policy if exists attachment_versions_select on public.attachment_versions;
create policy attachment_versions_select on public.attachment_versions
  for select to authenticated
  using (
    exists (
      select 1 from public.attachments a
      where a.id = attachment_id
        and a.workspace_id in (select public.current_workspace_ids())
        and public.can_view_task(a.task_id)
    )
  );

drop policy if exists attachment_versions_insert on public.attachment_versions;
create policy attachment_versions_insert on public.attachment_versions
  for insert to authenticated
  with check (
    exists (
      select 1 from public.attachments a
      where a.id = attachment_id
        and public.can_write_workspace(a.workspace_id)
        and public.can_view_task(a.task_id)
    )
  );

drop policy if exists attachment_versions_delete on public.attachment_versions;
create policy attachment_versions_delete on public.attachment_versions
  for delete to authenticated
  using (
    exists (
      select 1 from public.attachments a
      where a.id = attachment_id
        and public.can_write_workspace(a.workspace_id)
    )
  );

drop policy if exists proofing_annotations_select on public.proofing_annotations;
create policy proofing_annotations_select on public.proofing_annotations
  for select to authenticated
  using (
    exists (
      select 1 from public.attachments a
      where a.id = attachment_id
        and public.can_view_task(a.task_id)
    )
  );

drop policy if exists proofing_annotations_insert on public.proofing_annotations;
create policy proofing_annotations_insert on public.proofing_annotations
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.attachments a
      where a.id = attachment_id
        and public.can_write_workspace(a.workspace_id)
        and public.can_view_task(a.task_id)
    )
  );

drop policy if exists proofing_annotations_delete on public.proofing_annotations;
create policy proofing_annotations_delete on public.proofing_annotations
  for delete to authenticated
  using (
    author_id = auth.uid()
    and exists (
      select 1 from public.attachments a
      where a.id = attachment_id and public.can_write_workspace(a.workspace_id)
    )
  );

revoke all on table
  public.task_dependencies,
  public.comments,
  public.comment_reactions,
  public.task_activity,
  public.custom_field_definitions,
  public.custom_field_options,
  public.custom_field_values,
  public.attachments,
  public.attachment_versions,
  public.proofing_annotations
  from anon, authenticated;

grant select, insert, update, delete on table
  public.task_dependencies,
  public.comments,
  public.comment_reactions,
  public.custom_field_definitions,
  public.custom_field_options,
  public.custom_field_values,
  public.attachments,
  public.attachment_versions,
  public.proofing_annotations
  to authenticated;

grant select, insert on table public.task_activity to authenticated;

-- ---------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------
alter table public.comments replica identity full;
alter table public.comment_reactions replica identity full;
alter table public.task_activity replica identity full;
alter table public.custom_field_values replica identity full;
alter table public.attachments replica identity full;
alter table public.task_dependencies replica identity full;
alter table public.proofing_annotations replica identity full;

do $pub$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array[
      'comments',
      'comment_reactions',
      'task_activity',
      'custom_field_values',
      'attachments',
      'task_dependencies',
      'proofing_annotations'
    ]
    loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end
$pub$;

-- ---------------------------------------------------------------
-- Private Storage bucket
-- ---------------------------------------------------------------
do $storage$
begin
  if to_regnamespace('storage') is null then
    raise exception 'storage schema is required for private attachments';
  end if;

  insert into storage.buckets (id, name, public)
  values ('task-attachments', 'task-attachments', false)
  on conflict (id) do update set public = false;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit'
  ) then
    update storage.buckets
       set file_size_limit = 26214400
     where id = 'task-attachments';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types'
  ) then
    update storage.buckets
       set allowed_mime_types = array[
         'image/png', 'image/jpeg', 'image/gif', 'image/webp',
         'application/pdf',
         'video/mp4', 'video/webm', 'video/quicktime',
         'text/plain', 'text/markdown', 'text/css', 'text/javascript', 'text/csv',
         'text/xml', 'text/x-python', 'text/x-typescript', 'text/x-java-source',
         'application/json', 'application/xml', 'application/typescript'
       ]
     where id = 'task-attachments';
  end if;
end
$storage$;

drop policy if exists task_attachments_select on storage.objects;
create policy task_attachments_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'task-attachments'
    and public.can_read_attachment_object(name)
  );

drop policy if exists task_attachments_insert on storage.objects;
create policy task_attachments_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'task-attachments'
    and public.can_write_attachment_object(name)
  );

drop policy if exists task_attachments_update on storage.objects;
create policy task_attachments_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'task-attachments'
    and public.can_write_attachment_object(name)
  )
  with check (
    bucket_id = 'task-attachments'
    and public.can_write_attachment_object(name)
  );

drop policy if exists task_attachments_delete on storage.objects;
create policy task_attachments_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'task-attachments'
    and public.can_write_attachment_object(name)
  );
