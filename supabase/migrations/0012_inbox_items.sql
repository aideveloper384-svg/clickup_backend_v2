-- 0012_inbox_items.sql
-- Personal inbox rows for assignment, mention, and due-date changes.
-- Recipient-scoped RLS. No USING (true) / WITH CHECK (true).

create table if not exists public.inbox_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  kind text not null,
  title text not null,
  task_id uuid references public.tasks(id) on delete cascade,
  comment_id uuid references public.comments(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint inbox_items_kind_check check (kind in ('assignment', 'mention', 'due_date')),
  constraint inbox_items_title_length check (char_length(btrim(title)) between 1 and 500)
);

create index if not exists inbox_items_recipient_idx
  on public.inbox_items (recipient_id, workspace_id, created_at desc);

create or replace function public.inbox_items_freeze()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.workspace_id is distinct from old.workspace_id
     or new.recipient_id is distinct from old.recipient_id
     or new.actor_id is distinct from old.actor_id
     or new.kind is distinct from old.kind
     or new.title is distinct from old.title
     or new.task_id is distinct from old.task_id
     or new.comment_id is distinct from old.comment_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Inbox rows can only change read state';
  end if;
  return new;
end;
$$;

drop trigger if exists inbox_items_freeze on public.inbox_items;
create trigger inbox_items_freeze
  before update on public.inbox_items
  for each row execute function public.inbox_items_freeze();

create or replace function public.inbox_recipient_is_member(p_workspace_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = p_user_id
  );
$$;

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
  insert into public.inbox_items (
    workspace_id, recipient_id, actor_id, kind, title, task_id, comment_id
  ) values (
    p_workspace_id,
    p_recipient_id,
    p_actor_id,
    p_kind,
    pg_catalog.left(btrim(p_title), 500),
    p_task_id,
    p_comment_id
  );
exception
  when foreign_key_violation then
    return;
end;
$$;

create or replace function public.notify_task_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
  v_name text;
begin
  v_workspace := public.task_workspace_id(new.task_id);
  select t.task_name into v_name from public.tasks t where t.id = new.task_id;
  perform public.record_inbox_item(
    v_workspace,
    new.user_id,
    auth.uid(),
    'assignment',
    'Assigned: ' || coalesce(v_name, 'Task'),
    new.task_id,
    null
  );
  return new;
end;
$$;

drop trigger if exists task_assignees_notify_inbox on public.task_assignees;
create trigger task_assignees_notify_inbox
  after insert on public.task_assignees
  for each row execute function public.notify_task_assignment();

create or replace function public.notify_task_due_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
  v_assignee uuid;
begin
  if new.due_date is not distinct from old.due_date then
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
      'due_date',
      'Due date changed: ' || coalesce(new.task_name, 'Task'),
      new.id,
      null
    );
  end loop;
  return new;
end;
$$;

drop trigger if exists tasks_notify_due_date on public.tasks;
create trigger tasks_notify_due_date
  after update of due_date on public.tasks
  for each row execute function public.notify_task_due_date();

create or replace function public.notify_comment_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient uuid;
  v_name text;
begin
  select t.task_name into v_name from public.tasks t where t.id = new.task_id;
  for v_recipient in
    select distinct (m.match)[1]::uuid
    from pg_catalog.regexp_matches(
      coalesce(new.body_text, '') || ' ' || coalesce(new.body_html, ''),
      '@\[user:([0-9a-fA-F-]{36})',
      'g'
    ) as m(match)
  loop
    perform public.record_inbox_item(
      new.workspace_id,
      v_recipient,
      new.author_id,
      'mention',
      'Mention: ' || coalesce(v_name, 'Task'),
      new.task_id,
      new.id
    );
  end loop;
  return new;
exception
  when others then
    return new;
end;
$$;

drop trigger if exists comments_notify_mentions on public.comments;
create trigger comments_notify_mentions
  after insert on public.comments
  for each row execute function public.notify_comment_mentions();

alter table public.inbox_items enable row level security;

drop policy if exists inbox_items_select on public.inbox_items;
create policy inbox_items_select on public.inbox_items
  for select to authenticated
  using (
    recipient_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

drop policy if exists inbox_items_update on public.inbox_items;
create policy inbox_items_update on public.inbox_items
  for update to authenticated
  using (
    recipient_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  )
  with check (
    recipient_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

revoke all on table public.inbox_items from anon, authenticated;
grant select, update on table public.inbox_items to authenticated;

revoke all on function public.inbox_items_freeze() from public, anon, authenticated;
revoke all on function public.inbox_recipient_is_member(uuid, uuid) from public, anon, authenticated;
revoke all on function public.record_inbox_item(uuid, uuid, uuid, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.notify_task_assignment() from public, anon, authenticated;
revoke all on function public.notify_task_due_date() from public, anon, authenticated;
revoke all on function public.notify_comment_mentions() from public, anon, authenticated;
