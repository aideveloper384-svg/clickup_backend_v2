-- 0011_saved_views.sql
-- Saved project views (type, filters, sort, grouping) scoped to a list.
-- RLS follows workspace membership. No USING (true) / WITH CHECK (true).

create table if not exists public.saved_views (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  list_id uuid not null references public.lists(id) on delete cascade,
  name text not null,
  view_type text not null default 'list',
  filters jsonb not null default '{}'::jsonb,
  sort_field text not null default 'position',
  sort_direction text not null default 'asc',
  group_by text not null default 'status',
  is_pinned boolean not null default false,
  position integer not null default 0,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint saved_views_name_length check (char_length(btrim(name)) between 1 and 80),
  constraint saved_views_type_check check (view_type in ('list', 'board', 'calendar', 'table', 'gantt')),
  constraint saved_views_sort_field_check check (sort_field in ('position', 'name', 'due')),
  constraint saved_views_sort_direction_check check (sort_direction in ('asc', 'desc')),
  constraint saved_views_group_check check (group_by in ('status', 'priority', 'none')),
  constraint saved_views_filters_object check (jsonb_typeof(filters) = 'object')
);

create index if not exists saved_views_list_idx on public.saved_views (list_id, is_pinned, position);

drop trigger if exists saved_views_set_updated_at on public.saved_views;
create trigger saved_views_set_updated_at
  before update on public.saved_views
  for each row execute function public.set_updated_at();

alter table public.saved_views enable row level security;

drop policy if exists saved_views_select on public.saved_views;
create policy saved_views_select on public.saved_views
  for select to authenticated
  using (
    workspace_id in (select public.current_workspace_ids())
    and exists (
      select 1
      from public.lists l
      join public.spaces s on s.id = l.space_id
      where l.id = list_id
        and s.workspace_id = saved_views.workspace_id
    )
  );

drop policy if exists saved_views_insert on public.saved_views;
create policy saved_views_insert on public.saved_views
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.can_write_workspace(workspace_id)
    and exists (
      select 1
      from public.lists l
      join public.spaces s on s.id = l.space_id
      where l.id = list_id
        and s.workspace_id = saved_views.workspace_id
    )
  );

drop policy if exists saved_views_update on public.saved_views;
create policy saved_views_update on public.saved_views
  for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (
    public.can_write_workspace(workspace_id)
    and exists (
      select 1
      from public.lists l
      join public.spaces s on s.id = l.space_id
      where l.id = list_id
        and s.workspace_id = saved_views.workspace_id
    )
  );

drop policy if exists saved_views_delete on public.saved_views;
create policy saved_views_delete on public.saved_views
  for delete to authenticated
  using (public.can_write_workspace(workspace_id));

revoke all on table public.saved_views from anon, authenticated;
grant select, insert, update, delete on table public.saved_views to authenticated;
