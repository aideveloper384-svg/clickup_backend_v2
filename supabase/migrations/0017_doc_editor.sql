-- 0017_doc_editor.sql
-- Page versions, inline comments, and doc-to-task links. No USING (true).

create table if not exists public.doc_page_versions (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.doc_pages(id) on delete cascade,
  body_text text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.doc_inline_comments (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.doc_pages(id) on delete cascade,
  quote text not null,
  body text not null,
  author_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint doc_inline_comments_body_length check (char_length(btrim(body)) between 1 and 2000)
);

create table if not exists public.doc_task_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  doc_id uuid not null references public.docs(id) on delete cascade,
  page_id uuid not null references public.doc_pages(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  quote text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists doc_page_versions_page_idx on public.doc_page_versions (page_id, created_at desc);
create index if not exists doc_inline_comments_page_idx on public.doc_inline_comments (page_id, created_at);
create index if not exists doc_task_links_doc_idx on public.doc_task_links (doc_id, task_id);

create or replace function public.page_doc_id(p_page_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.doc_id from public.doc_pages p where p.id = p_page_id;
$$;

revoke all on function public.page_doc_id(uuid) from public, anon;
grant execute on function public.page_doc_id(uuid) to authenticated;

alter table public.doc_page_versions enable row level security;
alter table public.doc_inline_comments enable row level security;
alter table public.doc_task_links enable row level security;

drop policy if exists doc_page_versions_select on public.doc_page_versions;
create policy doc_page_versions_select on public.doc_page_versions
  for select to authenticated
  using (public.doc_access_level(public.page_doc_id(page_id)) is not null);

drop policy if exists doc_page_versions_insert on public.doc_page_versions;
create policy doc_page_versions_insert on public.doc_page_versions
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.doc_access_level(public.page_doc_id(page_id)) = 'edit'
  );

drop policy if exists doc_inline_comments_select on public.doc_inline_comments;
create policy doc_inline_comments_select on public.doc_inline_comments
  for select to authenticated
  using (public.doc_access_level(public.page_doc_id(page_id)) is not null);

drop policy if exists doc_inline_comments_insert on public.doc_inline_comments;
create policy doc_inline_comments_insert on public.doc_inline_comments
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.doc_access_level(public.page_doc_id(page_id)) in ('comment', 'edit')
  );

drop policy if exists doc_task_links_select on public.doc_task_links;
create policy doc_task_links_select on public.doc_task_links
  for select to authenticated
  using (public.doc_access_level(doc_id) is not null);

drop policy if exists doc_task_links_insert on public.doc_task_links;
create policy doc_task_links_insert on public.doc_task_links
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.doc_access_level(doc_id) = 'edit'
    and workspace_id in (select public.current_workspace_ids())
  );

revoke all on table public.doc_page_versions from anon, authenticated;
revoke all on table public.doc_inline_comments from anon, authenticated;
revoke all on table public.doc_task_links from anon, authenticated;
grant select, insert on table public.doc_page_versions to authenticated;
grant select, insert on table public.doc_inline_comments to authenticated;
grant select, insert on table public.doc_task_links to authenticated;
