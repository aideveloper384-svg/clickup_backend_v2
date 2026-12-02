-- 0018_doc_collab.sql
-- Append-only Yjs updates, synced blocks, and cell-level sheets. No USING (true).

alter table public.doc_pages add column if not exists html_snapshot text not null default '';

create table if not exists public.doc_yjs_updates (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.doc_pages(id) on delete cascade,
  update_b64 text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint doc_yjs_updates_payload check (char_length(update_b64) between 1 and 200000)
);

create table if not exists public.doc_synced_blocks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  body_text text not null default '',
  created_by uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now()
);

create table if not exists public.doc_page_synced (
  page_id uuid not null references public.doc_pages(id) on delete cascade,
  block_id uuid not null references public.doc_synced_blocks(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  primary key (page_id, block_id)
);

create table if not exists public.sheets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  row_count integer not null default 2,
  col_count integer not null default 2,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sheets_title_length check (char_length(btrim(title)) between 1 and 200),
  constraint sheets_size check (row_count between 1 and 50 and col_count between 1 and 26)
);

create table if not exists public.sheet_cells (
  sheet_id uuid not null references public.sheets(id) on delete cascade,
  row_index integer not null,
  col_index integer not null,
  value text not null default '',
  updated_by uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (sheet_id, row_index, col_index),
  constraint sheet_cells_position check (row_index >= 0 and col_index >= 0),
  constraint sheet_cells_value_length check (char_length(value) <= 2000)
);

create index if not exists doc_yjs_updates_page_idx on public.doc_yjs_updates (page_id, created_at);
create index if not exists doc_synced_blocks_workspace_idx on public.doc_synced_blocks (workspace_id, updated_at desc);
create index if not exists sheets_workspace_idx on public.sheets (workspace_id, updated_at desc);

alter table public.doc_yjs_updates enable row level security;
alter table public.doc_synced_blocks enable row level security;
alter table public.doc_page_synced enable row level security;
alter table public.sheets enable row level security;
alter table public.sheet_cells enable row level security;

drop policy if exists doc_yjs_updates_select on public.doc_yjs_updates;
create policy doc_yjs_updates_select on public.doc_yjs_updates
  for select to authenticated
  using (public.doc_access_level(public.page_doc_id(page_id)) is not null);

drop policy if exists doc_yjs_updates_insert on public.doc_yjs_updates;
create policy doc_yjs_updates_insert on public.doc_yjs_updates
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.doc_access_level(public.page_doc_id(page_id)) = 'edit'
  );

drop policy if exists doc_synced_blocks_select on public.doc_synced_blocks;
create policy doc_synced_blocks_select on public.doc_synced_blocks
  for select to authenticated
  using (workspace_id in (select public.current_workspace_ids()));

drop policy if exists doc_synced_blocks_insert on public.doc_synced_blocks;
create policy doc_synced_blocks_insert on public.doc_synced_blocks
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.can_write_workspace(workspace_id)
  );

drop policy if exists doc_synced_blocks_update on public.doc_synced_blocks;
create policy doc_synced_blocks_update on public.doc_synced_blocks
  for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (public.can_write_workspace(workspace_id));

drop policy if exists doc_page_synced_select on public.doc_page_synced;
create policy doc_page_synced_select on public.doc_page_synced
  for select to authenticated
  using (public.doc_access_level(public.page_doc_id(page_id)) is not null);

drop policy if exists doc_page_synced_insert on public.doc_page_synced;
create policy doc_page_synced_insert on public.doc_page_synced
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.doc_access_level(public.page_doc_id(page_id)) = 'edit'
  );

drop policy if exists sheets_select on public.sheets;
create policy sheets_select on public.sheets
  for select to authenticated
  using (workspace_id in (select public.current_workspace_ids()));

drop policy if exists sheets_insert on public.sheets;
create policy sheets_insert on public.sheets
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.can_write_workspace(workspace_id)
  );

drop policy if exists sheets_update on public.sheets;
create policy sheets_update on public.sheets
  for update to authenticated
  using (public.can_write_workspace(workspace_id))
  with check (public.can_write_workspace(workspace_id));

drop policy if exists sheet_cells_select on public.sheet_cells;
create policy sheet_cells_select on public.sheet_cells
  for select to authenticated
  using (
    exists (
      select 1 from public.sheets s
      where s.id = sheet_id
        and s.workspace_id in (select public.current_workspace_ids())
    )
  );

drop policy if exists sheet_cells_insert on public.sheet_cells;
create policy sheet_cells_insert on public.sheet_cells
  for insert to authenticated
  with check (
    updated_by = auth.uid()
    and exists (
      select 1 from public.sheets s
      where s.id = sheet_id
        and public.can_write_workspace(s.workspace_id)
    )
  );

drop policy if exists sheet_cells_update on public.sheet_cells;
create policy sheet_cells_update on public.sheet_cells
  for update to authenticated
  using (
    exists (
      select 1 from public.sheets s
      where s.id = sheet_id
        and public.can_write_workspace(s.workspace_id)
    )
  )
  with check (
    updated_by = auth.uid()
    and exists (
      select 1 from public.sheets s
      where s.id = sheet_id
        and public.can_write_workspace(s.workspace_id)
    )
  );

drop policy if exists sheet_cells_delete on public.sheet_cells;
create policy sheet_cells_delete on public.sheet_cells
  for delete to authenticated
  using (
    exists (
      select 1 from public.sheets s
      where s.id = sheet_id
        and public.can_write_workspace(s.workspace_id)
    )
  );

revoke all on table public.doc_yjs_updates from anon, authenticated;
revoke all on table public.doc_synced_blocks from anon, authenticated;
revoke all on table public.doc_page_synced from anon, authenticated;
revoke all on table public.sheets from anon, authenticated;
revoke all on table public.sheet_cells from anon, authenticated;
grant select, insert on table public.doc_yjs_updates to authenticated;
grant select, insert, update on table public.doc_synced_blocks to authenticated;
grant select, insert on table public.doc_page_synced to authenticated;
grant select, insert, update on table public.sheets to authenticated;
grant select, insert, update, delete on table public.sheet_cells to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'doc_yjs_updates'
  ) then
    alter publication supabase_realtime add table public.doc_yjs_updates;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'sheet_cells'
  ) then
    alter publication supabase_realtime add table public.sheet_cells;
  end if;
end $$;
