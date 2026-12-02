-- 0016_docs_hub.sql
-- Docs, nested pages, permissions, templates, covers, and notepad.
-- No USING (true).

create table if not exists public.docs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null,
  kind text not null default 'doc',
  visibility text not null default 'private',
  wiki_verified boolean not null default false,
  is_template boolean not null default false,
  cover_path text,
  tags text[] not null default '{}',
  share_token text,
  share_revoked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint docs_title_length check (char_length(btrim(title)) between 1 and 200),
  constraint docs_kind_check check (kind in ('doc', 'wiki', 'meeting_notes')),
  constraint docs_visibility_check check (visibility in ('private', 'protected', 'public'))
);

create table if not exists public.doc_pages (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.docs(id) on delete cascade,
  parent_page_id uuid references public.doc_pages(id) on delete cascade,
  title text not null,
  body_text text not null default '',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint doc_pages_title_length check (char_length(btrim(title)) between 1 and 200)
);

create table if not exists public.doc_permissions (
  doc_id uuid not null references public.docs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  access text not null,
  created_at timestamptz not null default now(),
  primary key (doc_id, user_id),
  constraint doc_permissions_access_check check (access in ('view', 'comment', 'edit'))
);

create table if not exists public.notepads (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body_text text not null default '',
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index if not exists docs_workspace_idx on public.docs (workspace_id, updated_at desc);
create unique index if not exists docs_share_token_idx
  on public.docs (share_token) where share_token is not null;
create index if not exists doc_pages_doc_idx on public.doc_pages (doc_id, parent_page_id, position);

drop trigger if exists docs_set_updated_at on public.docs;
create trigger docs_set_updated_at
  before update on public.docs
  for each row execute function public.set_updated_at();

drop trigger if exists doc_pages_set_updated_at on public.doc_pages;
create trigger doc_pages_set_updated_at
  before update on public.doc_pages
  for each row execute function public.set_updated_at();

create or replace function public.doc_access_level(p_doc_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_doc public.docs%rowtype;
  v_grant text;
begin
  select * into v_doc from public.docs d where d.id = p_doc_id;
  if v_doc.id is null or auth.uid() is null then
    return null;
  end if;
  if v_doc.created_by = auth.uid() then
    return 'edit';
  end if;
  select p.access into v_grant
  from public.doc_permissions p
  where p.doc_id = v_doc.id and p.user_id = auth.uid();
  if v_grant is not null then
    return v_grant;
  end if;
  if v_doc.visibility = 'private' then
    return null;
  end if;
  if v_doc.workspace_id not in (select public.current_workspace_ids()) then
    return null;
  end if;
  if public.is_workspace_admin(v_doc.workspace_id) then
    return 'edit';
  end if;
  return 'view';
end;
$$;

revoke all on function public.doc_access_level(uuid) from public, anon;
grant execute on function public.doc_access_level(uuid) to authenticated;

create or replace function public.read_shared_doc(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_doc public.docs%rowtype;
  v_pages jsonb;
begin
  if p_token is null or char_length(p_token) < 16 then
    return null;
  end if;
  select * into v_doc
  from public.docs d
  where d.share_token = p_token
    and d.share_revoked = false;
  if v_doc.id is null then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'title', p.title,
    'bodyText', p.body_text,
    'parentPageId', p.parent_page_id,
    'position', p.position
  ) order by p.position), '[]'::jsonb)
  into v_pages
  from public.doc_pages p
  where p.doc_id = v_doc.id;
  return jsonb_build_object(
    'title', v_doc.title,
    'kind', v_doc.kind,
    'pages', v_pages
  );
end;
$$;

revoke all on function public.read_shared_doc(text) from public;
grant execute on function public.read_shared_doc(text) to anon, authenticated;

alter table public.docs enable row level security;
alter table public.doc_pages enable row level security;
alter table public.doc_permissions enable row level security;
alter table public.notepads enable row level security;

drop policy if exists docs_select on public.docs;
create policy docs_select on public.docs
  for select to authenticated
  using (public.doc_access_level(id) is not null);

drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
    and public.can_write_workspace(workspace_id)
  );

drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs
  for update to authenticated
  using (public.doc_access_level(id) = 'edit')
  with check (public.doc_access_level(id) = 'edit');

drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs
  for delete to authenticated
  using (public.doc_access_level(id) = 'edit');

drop policy if exists doc_pages_select on public.doc_pages;
create policy doc_pages_select on public.doc_pages
  for select to authenticated
  using (public.doc_access_level(doc_id) is not null);

drop policy if exists doc_pages_insert on public.doc_pages;
create policy doc_pages_insert on public.doc_pages
  for insert to authenticated
  with check (public.doc_access_level(doc_id) = 'edit');

drop policy if exists doc_pages_update on public.doc_pages;
create policy doc_pages_update on public.doc_pages
  for update to authenticated
  using (public.doc_access_level(doc_id) = 'edit')
  with check (public.doc_access_level(doc_id) = 'edit');

drop policy if exists doc_pages_delete on public.doc_pages;
create policy doc_pages_delete on public.doc_pages
  for delete to authenticated
  using (public.doc_access_level(doc_id) = 'edit');

drop policy if exists doc_permissions_select on public.doc_permissions;
create policy doc_permissions_select on public.doc_permissions
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.doc_access_level(doc_id) is not null
  );

drop policy if exists doc_permissions_insert on public.doc_permissions;
create policy doc_permissions_insert on public.doc_permissions
  for insert to authenticated
  with check (public.doc_access_level(doc_id) = 'edit');

drop policy if exists doc_permissions_update on public.doc_permissions;
create policy doc_permissions_update on public.doc_permissions
  for update to authenticated
  using (public.doc_access_level(doc_id) = 'edit')
  with check (public.doc_access_level(doc_id) = 'edit');

drop policy if exists doc_permissions_delete on public.doc_permissions;
create policy doc_permissions_delete on public.doc_permissions
  for delete to authenticated
  using (public.doc_access_level(doc_id) = 'edit');

drop policy if exists notepads_all on public.notepads;
create policy notepads_all on public.notepads
  for all to authenticated
  using (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  )
  with check (
    user_id = auth.uid()
    and workspace_id in (select public.current_workspace_ids())
  );

revoke all on table public.docs from anon, authenticated;
revoke all on table public.doc_pages from anon, authenticated;
revoke all on table public.doc_permissions from anon, authenticated;
revoke all on table public.notepads from anon, authenticated;
grant select, insert, update, delete on table public.docs to authenticated;
grant select, insert, update, delete on table public.doc_pages to authenticated;
grant select, insert, update, delete on table public.doc_permissions to authenticated;
grant select, insert, update, delete on table public.notepads to authenticated;

create or replace function public.can_read_doc_cover(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when split_part(p_name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
    then public.doc_access_level(split_part(p_name, '/', 1)::uuid) is not null
    else false
  end;
$$;

create or replace function public.can_write_doc_cover(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when split_part(p_name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
    then public.doc_access_level(split_part(p_name, '/', 1)::uuid) = 'edit'
    else false
  end;
$$;

revoke all on function public.can_read_doc_cover(text) from public, anon;
revoke all on function public.can_write_doc_cover(text) from public, anon;
grant execute on function public.can_read_doc_cover(text) to authenticated;
grant execute on function public.can_write_doc_cover(text) to authenticated;

do $storage$
begin
  if to_regnamespace('storage') is null then
    raise exception 'storage schema is required for doc covers';
  end if;
  insert into storage.buckets (id, name, public)
  values ('doc-covers', 'doc-covers', false)
  on conflict (id) do update set public = false;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit'
  ) then
    update storage.buckets set file_size_limit = 5242880 where id = 'doc-covers';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types'
  ) then
    update storage.buckets
       set allowed_mime_types = array['image/png', 'image/jpeg', 'image/gif', 'image/webp']
     where id = 'doc-covers';
  end if;
end
$storage$;

drop policy if exists doc_covers_select on storage.objects;
create policy doc_covers_select on storage.objects
  for select to authenticated
  using (bucket_id = 'doc-covers' and public.can_read_doc_cover(name));

drop policy if exists doc_covers_insert on storage.objects;
create policy doc_covers_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'doc-covers' and public.can_write_doc_cover(name));

drop policy if exists doc_covers_update on storage.objects;
create policy doc_covers_update on storage.objects
  for update to authenticated
  using (bucket_id = 'doc-covers' and public.can_write_doc_cover(name))
  with check (bucket_id = 'doc-covers' and public.can_write_doc_cover(name));

drop policy if exists doc_covers_delete on storage.objects;
create policy doc_covers_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'doc-covers' and public.can_write_doc_cover(name));
