-- 0013_prompt_1_5_gaps.sql
-- Private container access, richer saved views, reminders, inbox triage,
-- home card order, and recent searches. No USING (true) / WITH CHECK (true).

-- ---------------------------------------------------------------
-- Private containers
-- ---------------------------------------------------------------
create table if not exists public.container_access (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid references public.spaces(id) on delete cascade,
  folder_id uuid references public.folders(id) on delete cascade,
  list_id uuid references public.lists(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint container_access_one_target check (
    (space_id is not null)::int + (folder_id is not null)::int + (list_id is not null)::int = 1
  )
);

create unique index if not exists container_access_space_idx
  on public.container_access (user_id, space_id) where space_id is not null;
create unique index if not exists container_access_folder_idx
  on public.container_access (user_id, folder_id) where folder_id is not null;
create unique index if not exists container_access_list_idx
  on public.container_access (user_id, list_id) where list_id is not null;

create or replace function public.can_see_private_container(
  p_workspace_id uuid,
  p_space_id uuid,
  p_folder_id uuid,
  p_list_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_workspace_admin(p_workspace_id)
    or exists (
      select 1
      from public.container_access ca
      where ca.user_id = auth.uid()
        and ca.workspace_id = p_workspace_id
        and (
          (p_space_id is not null and ca.space_id = p_space_id)
          or (p_folder_id is not null and ca.folder_id = p_folder_id)
          or (p_list_id is not null and ca.list_id = p_list_id)
        )
    );
$$;

create or replace function public.grant_private_container()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
begin
  if auth.uid() is null or not coalesce(new.is_private, false) then
    return new;
  end if;
  if tg_table_name = 'spaces' then
    v_workspace := new.workspace_id;
    insert into public.container_access (workspace_id, user_id, space_id)
    values (v_workspace, auth.uid(), new.id)
    on conflict (user_id, space_id) where space_id is not null do nothing;
  elsif tg_table_name = 'folders' then
    select s.workspace_id into v_workspace from public.spaces s where s.id = new.space_id;
    insert into public.container_access (workspace_id, user_id, folder_id)
    values (v_workspace, auth.uid(), new.id)
    on conflict (user_id, folder_id) where folder_id is not null do nothing;
  elsif tg_table_name = 'lists' then
    select s.workspace_id into v_workspace
    from public.spaces s
    where s.id = new.space_id;
    insert into public.container_access (workspace_id, user_id, list_id)
    values (v_workspace, auth.uid(), new.id)
    on conflict (user_id, list_id) where list_id is not null do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists spaces_grant_private on public.spaces;
create trigger spaces_grant_private
  after insert or update of is_private on public.spaces
  for each row execute function public.grant_private_container();

drop trigger if exists folders_grant_private on public.folders;
create trigger folders_grant_private
  after insert or update of is_private on public.folders
  for each row execute function public.grant_private_container();

drop trigger if exists lists_grant_private on public.lists;
create trigger lists_grant_private
  after insert or update of is_private on public.lists
  for each row execute function public.grant_private_container();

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
  v_space_id uuid;
  v_folder_id uuid;
  v_space_private boolean;
  v_folder_private boolean;
  v_list_private boolean;
begin
  select t.list_id, t.creator_id, t.is_private
  into v_list_id, v_creator_id, v_is_private
  from public.tasks t
  where t.id = p_task_id;

  if v_list_id is null then
    return false;
  end if;

  select s.workspace_id, s.id, s.is_private, l.folder_id, l.is_private, coalesce(f.is_private, false)
  into v_workspace_id, v_space_id, v_space_private, v_folder_id, v_list_private, v_folder_private
  from public.lists l
  join public.spaces s on s.id = l.space_id
  left join public.folders f on f.id = l.folder_id
  where l.id = v_list_id;

  if v_workspace_id is null or public.current_workspace_role(v_workspace_id) is null then
    return false;
  end if;

  if v_space_private and not public.can_see_private_container(v_workspace_id, v_space_id, null, null) then
    return false;
  end if;
  if v_folder_private and not public.can_see_private_container(v_workspace_id, null, v_folder_id, null) then
    return false;
  end if;
  if v_list_private and not public.can_see_private_container(v_workspace_id, null, null, v_list_id) then
    return false;
  end if;

  if not v_is_private then
    return true;
  end if;

  return public.can_view_private_task(p_task_id, v_list_id, v_creator_id);
end;
$$;

drop policy if exists spaces_select_member on public.spaces;
create policy spaces_select_member on public.spaces
  for select to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and (
      is_private = false
      or public.can_see_private_container(workspace_id, id, null, null)
    )
  );

drop policy if exists folders_select_member on public.folders;
create policy folders_select_member on public.folders
  for select to authenticated
  using (
    exists (
      select 1
      from public.spaces s
      where s.id = space_id
        and s.workspace_id in (select public.current_workspace_ids())
        and (
          s.is_private = false
          or public.can_see_private_container(s.workspace_id, s.id, null, null)
        )
    )
    and (
      is_private = false
      or exists (
        select 1 from public.spaces s
        where s.id = space_id
          and public.can_see_private_container(s.workspace_id, null, folders.id, null)
      )
    )
  );

drop policy if exists lists_select_member on public.lists;
create policy lists_select_member on public.lists
  for select to authenticated
  using (
    exists (
      select 1
      from public.spaces s
      left join public.folders f on f.id = lists.folder_id
      where s.id = lists.space_id
        and s.workspace_id in (select public.current_workspace_ids())
        and (s.is_private = false or public.can_see_private_container(s.workspace_id, s.id, null, null))
        and (f.id is null or f.is_private = false or public.can_see_private_container(s.workspace_id, null, f.id, null))
        and (lists.is_private = false or public.can_see_private_container(s.workspace_id, null, null, lists.id))
    )
  );

drop policy if exists tasks_select_member on public.tasks;
create policy tasks_select_member on public.tasks
  for select to authenticated
  using (public.can_view_task(id));

alter table public.container_access enable row level security;

drop policy if exists container_access_select on public.container_access;
create policy container_access_select on public.container_access
  for select to authenticated
  using (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

drop policy if exists container_access_insert on public.container_access;
create policy container_access_insert on public.container_access
  for insert to authenticated
  with check (
    public.is_workspace_admin(workspace_id)
    and public.inbox_recipient_is_member(workspace_id, user_id)
  );

drop policy if exists container_access_delete on public.container_access;
create policy container_access_delete on public.container_access
  for delete to authenticated
  using (public.is_workspace_admin(workspace_id));

revoke all on table public.container_access from anon, authenticated;
grant select, insert, delete on table public.container_access to authenticated;

revoke all on function public.can_see_private_container(uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.grant_private_container() from public, anon, authenticated;
grant execute on function public.can_see_private_container(uuid, uuid, uuid, uuid) to authenticated;
grant execute on function public.can_view_task(uuid) to authenticated;
grant execute on function public.inbox_recipient_is_member(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------
-- Saved views: visibility, icon, share token, favorites, config
-- ---------------------------------------------------------------
alter table public.saved_views
  add column if not exists visibility text not null default 'default',
  add column if not exists icon text not null default 'list',
  add column if not exists share_token text,
  add column if not exists share_revoked boolean not null default false,
  add column if not exists is_favorite boolean not null default false,
  add column if not exists config jsonb not null default '{}'::jsonb;

alter table public.saved_views drop constraint if exists saved_views_visibility_check;
alter table public.saved_views
  add constraint saved_views_visibility_check
  check (visibility in ('private', 'default', 'protected', 'required'));

alter table public.saved_views drop constraint if exists saved_views_type_check;
alter table public.saved_views
  add constraint saved_views_type_check
  check (view_type in (
    'list', 'board', 'calendar', 'table', 'gantt',
    'timeline', 'workload', 'map', 'activity', 'everything', 'embed'
  ));

create unique index if not exists saved_views_share_token_idx
  on public.saved_views (share_token) where share_token is not null;

alter table public.tasks
  add column if not exists baseline_start timestamptz,
  add column if not exists baseline_due timestamptz;

create or replace function public.read_shared_view(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_view public.saved_views%rowtype;
  v_tasks jsonb;
begin
  if p_token is null or char_length(p_token) < 16 then
    return null;
  end if;
  select * into v_view
  from public.saved_views sv
  where sv.share_token = p_token
    and sv.share_revoked = false;
  if v_view.id is null then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'taskName', t.task_name,
    'status', t.status,
    'dueDate', t.due_date
  )), '[]'::jsonb)
  into v_tasks
  from public.tasks t
  where t.list_id = v_view.list_id
    and t.archived_at is null
    and t.deleted_at is null
    and t.is_private = false;
  return jsonb_build_object(
    'name', v_view.name,
    'viewType', v_view.view_type,
    'tasks', v_tasks
  );
end;
$$;

revoke all on function public.read_shared_view(text) from public;
grant execute on function public.read_shared_view(text) to anon, authenticated;

-- ---------------------------------------------------------------
-- Reminders
-- ---------------------------------------------------------------
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  creator_id uuid not null references auth.users(id) on delete cascade,
  assignee_id uuid references auth.users(id) on delete set null,
  title text not null,
  remind_at timestamptz not null,
  recurrence text not null default 'none',
  completed_at timestamptz,
  snoozed_until timestamptz,
  task_id uuid references public.tasks(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reminders_title_length check (char_length(btrim(title)) between 1 and 200),
  constraint reminders_recurrence_check check (recurrence in ('none', 'daily', 'weekly'))
);

create index if not exists reminders_user_idx
  on public.reminders (workspace_id, creator_id, assignee_id, remind_at);

drop trigger if exists reminders_set_updated_at on public.reminders;
create trigger reminders_set_updated_at
  before update on public.reminders
  for each row execute function public.set_updated_at();

alter table public.reminders enable row level security;

drop policy if exists reminders_select on public.reminders;
create policy reminders_select on public.reminders
  for select to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and (creator_id = auth.uid() or assignee_id = auth.uid())
  );

drop policy if exists reminders_insert on public.reminders;
create policy reminders_insert on public.reminders
  for insert to authenticated
  with check (
    creator_id = auth.uid()
    and public.can_write_workspace(workspace_id)
    and (assignee_id is null or public.inbox_recipient_is_member(workspace_id, assignee_id))
  );

drop policy if exists reminders_update on public.reminders;
create policy reminders_update on public.reminders
  for update to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and (creator_id = auth.uid() or assignee_id = auth.uid())
  )
  with check (
    workspace_id in (select public.current_workspace_ids())
    and (creator_id = auth.uid() or assignee_id = auth.uid())
  );

drop policy if exists reminders_delete on public.reminders;
create policy reminders_delete on public.reminders
  for delete to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and (creator_id = auth.uid() or assignee_id = auth.uid())
  );

revoke all on table public.reminders from anon, authenticated;
grant select, insert, update, delete on table public.reminders to authenticated;

-- ---------------------------------------------------------------
-- Inbox triage
-- ---------------------------------------------------------------
alter table public.inbox_items
  add column if not exists snoozed_until timestamptz,
  add column if not exists cleared_at timestamptz;

alter table public.inbox_items drop constraint if exists inbox_items_kind_check;
alter table public.inbox_items
  add constraint inbox_items_kind_check
  check (kind in ('assignment', 'mention', 'due_date', 'reply', 'status'));

create table if not exists public.inbox_mutes (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, task_id)
);

alter table public.inbox_mutes enable row level security;

drop policy if exists inbox_mutes_all on public.inbox_mutes;
create policy inbox_mutes_select on public.inbox_mutes
  for select to authenticated
  using (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()));
create policy inbox_mutes_insert on public.inbox_mutes
  for insert to authenticated
  with check (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()));
create policy inbox_mutes_delete on public.inbox_mutes
  for delete to authenticated
  using (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()));

revoke all on table public.inbox_mutes from anon, authenticated;
grant select, insert, delete on table public.inbox_mutes to authenticated;

create or replace function public.notify_comment_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent_author uuid;
  v_name text;
begin
  if new.parent_comment_id is null then
    return new;
  end if;
  select c.author_id into v_parent_author
  from public.comments c
  where c.id = new.parent_comment_id;
  select t.task_name into v_name from public.tasks t where t.id = new.task_id;
  perform public.record_inbox_item(
    new.workspace_id,
    v_parent_author,
    new.author_id,
    'reply',
    'Reply: ' || coalesce(v_name, 'Task'),
    new.task_id,
    new.id
  );
  return new;
end;
$$;

drop trigger if exists comments_notify_reply on public.comments;
create trigger comments_notify_reply
  after insert on public.comments
  for each row execute function public.notify_comment_reply();

create or replace function public.notify_task_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
  v_assignee uuid;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  v_workspace := public.task_workspace_id(new.id);
  for v_assignee in
    select ta.user_id from public.task_assignees ta where ta.task_id = new.id
  loop
    perform public.record_inbox_item(
      v_workspace,
      v_assignee,
      auth.uid(),
      'status',
      'Status changed: ' || coalesce(new.task_name, 'Task'),
      new.id,
      null
    );
  end loop;
  return new;
end;
$$;

drop trigger if exists tasks_notify_status on public.tasks;
create trigger tasks_notify_status
  after update of status on public.tasks
  for each row execute function public.notify_task_status();

revoke all on function public.notify_comment_reply() from public, anon, authenticated;
revoke all on function public.notify_task_status() from public, anon, authenticated;

alter table public.inbox_items replica identity full;
do $pub$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'inbox_items'
     ) then
    alter publication supabase_realtime add table public.inbox_items;
  end if;
end
$pub$;

-- ---------------------------------------------------------------
-- Home layout and recent searches
-- ---------------------------------------------------------------
create table if not exists public.home_card_orders (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  card_key text not null,
  position integer not null default 0,
  primary key (workspace_id, user_id, card_key),
  constraint home_card_key_check check (card_key in (
    'recents', 'my-work', 'assigned', 'favorites', 'priorities',
    'personal-list', 'assigned-comments', 'agenda', 'reminders'
  ))
);

create table if not exists public.recent_searches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  query text not null,
  searched_at timestamptz not null default now(),
  constraint recent_searches_query_length check (char_length(btrim(query)) between 1 and 120)
);

create index if not exists recent_searches_user_idx
  on public.recent_searches (user_id, workspace_id, searched_at desc);

alter table public.home_card_orders enable row level security;
alter table public.recent_searches enable row level security;

create policy home_card_orders_select on public.home_card_orders
  for select to authenticated
  using (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()));
create policy home_card_orders_insert on public.home_card_orders
  for insert to authenticated
  with check (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()));
create policy home_card_orders_update on public.home_card_orders
  for update to authenticated
  using (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()))
  with check (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()));

create policy recent_searches_select on public.recent_searches
  for select to authenticated
  using (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()));
create policy recent_searches_insert on public.recent_searches
  for insert to authenticated
  with check (user_id = auth.uid() and workspace_id in (select public.current_workspace_ids()));
create policy recent_searches_delete on public.recent_searches
  for delete to authenticated
  using (user_id = auth.uid());

revoke all on table public.home_card_orders from anon, authenticated;
revoke all on table public.recent_searches from anon, authenticated;
grant select, insert, update on table public.home_card_orders to authenticated;
grant select, insert, delete on table public.recent_searches to authenticated;
