-- 0003_rpc.sql
-- Client-facing RPCs. Every function is SECURITY DEFINER with search_path = '',
-- schema-qualified objects, explicit auth/input validation, and no PUBLIC/anon EXECUTE.

-- ---------------------------------------------------------------
-- 1) bootstrap_current_user()
--    Idempotent: repeated calls neither duplicate rows nor recreate defaults.
-- ---------------------------------------------------------------
create or replace function public.bootstrap_current_user()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_full_name text;
  v_avatar_url text;
  v_profile public.profiles;
  v_active_workspace_id uuid;
  v_active_workspace public.workspaces;
  v_workspace public.workspaces;
  v_space public.spaces;
  v_list public.lists;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  -- Serialize concurrent first logins for the same auth user.
  perform pg_advisory_xact_lock(pg_catalog.hashtext(v_user_id::text), 1789);

  select pg_catalog.lower(pg_catalog.btrim(u.email)),
         nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'full_name'), ''),
         nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'avatar_url'), '')
  into v_email, v_full_name, v_avatar_url
  from auth.users u
  where u.id = v_user_id;

  if not found then
    raise exception 'Auth user not found';
  end if;

  v_email := pg_catalog.lower(pg_catalog.btrim(coalesce(v_email, auth.jwt() ->> 'email', '')));
  if v_email = '' then
    v_email := pg_catalog.lower(
      pg_catalog.regexp_replace(v_user_id::text, '[^a-z0-9]', '', 'g')
    ) || '@example.invalid';
  end if;

  -- Fallback name is the local part of the email (or a stable generic name).
  v_full_name := coalesce(
    v_full_name,
    nullif(pg_catalog.split_part(v_email, '@', 1), ''),
    'User'
  );

  insert into public.profiles as p (id, email, full_name, avatar_url, created_at, updated_at)
  values (v_user_id, v_email, v_full_name, v_avatar_url, pg_catalog.now(), pg_catalog.now())
  on conflict (id) do update
  set email = excluded.email,
      full_name = coalesce(nullif(pg_catalog.btrim(p.full_name), ''), excluded.full_name),
      avatar_url = coalesce(p.avatar_url, excluded.avatar_url),
      updated_at = pg_catalog.now();

  -- Link pending invitations first. Memberships created here count as real
  -- memberships, so invited users do NOT get a redundant default workspace.
  with pending as (
    select i.id, i.workspace_id, i.role
    from public.invitations i
    where i.status = 'PENDING'
      and i.email = v_email
      and i.expires_at > pg_catalog.now()
    for update
  ), invited_memberships as (
    insert into public.workspace_members (workspace_id, user_id, role, joined_at)
    select p.workspace_id, v_user_id, p.role, pg_catalog.now()
    from pending p
    on conflict (workspace_id, user_id) do nothing
    returning workspace_id
  )
  update public.invitations i
  set status = 'ACCEPTED', updated_at = pg_catalog.now()
  from pending p
  where i.id = p.id;

  if not exists (
    select 1 from public.workspace_members wm where wm.user_id = v_user_id
  ) then
    insert into public.workspaces (id, name, description, created_by, created_at, updated_at)
    values (
      pg_catalog.gen_random_uuid(),
      v_full_name || '''s workspace',
      'This is your default workspace',
      v_user_id,
      pg_catalog.now(),
      pg_catalog.now()
    )
    returning * into v_workspace;

    insert into public.workspace_members (workspace_id, user_id, role, joined_at)
    values (v_workspace.id, v_user_id, 'ADMIN', pg_catalog.now())
    on conflict (workspace_id, user_id) do nothing;

    insert into public.spaces (
      id, workspace_id, name, description, is_private, icon_active_color, icon_name, created_at, updated_at
    )
    values (
      pg_catalog.gen_random_uuid(), v_workspace.id, 'Space', '', false, 'indigo-500', '',
      pg_catalog.now(), pg_catalog.now()
    )
    returning * into v_space;

    insert into public.lists (id, space_id, name, is_private, created_at, updated_at)
    values (pg_catalog.gen_random_uuid(), v_space.id, 'List', false, pg_catalog.now(), pg_catalog.now())
    returning * into v_list;
  end if;

  select p.active_workspace_id into v_active_workspace_id
  from public.profiles p
  where p.id = v_user_id;

  if v_active_workspace_id is null or not exists (
    select 1
    from public.workspace_members wm
    where wm.user_id = v_user_id and wm.workspace_id = v_active_workspace_id
  ) then
    select wm.workspace_id into v_active_workspace_id
    from public.workspace_members wm
    where wm.user_id = v_user_id
    order by wm.joined_at asc, wm.workspace_id asc
    limit 1;

    if v_active_workspace_id is not null then
      update public.profiles p
      set active_workspace_id = v_active_workspace_id, updated_at = pg_catalog.now()
      where p.id = v_user_id;
    end if;
  end if;

  select * into v_profile from public.profiles p where p.id = v_user_id;
  select * into v_active_workspace from public.workspaces w where w.id = v_active_workspace_id;

  if v_workspace.id is null and v_active_workspace_id is not null then
    v_workspace := v_active_workspace;
    select * into v_space
    from public.spaces s
    where s.workspace_id = v_active_workspace_id
    order by s.created_at asc, s.id asc
    limit 1;

    if v_space.id is not null then
      select * into v_list
      from public.lists l
      where l.space_id = v_space.id
      order by l.created_at asc, l.id asc
      limit 1;
    end if;
  end if;

  return pg_catalog.jsonb_build_object(
    'profile', coalesce(pg_catalog.to_jsonb(v_profile), '{}'::jsonb),
    'memberships', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(wm) order by wm.joined_at, wm.workspace_id)
      from public.workspace_members wm
      where wm.user_id = v_user_id
    ), '[]'::jsonb),
    'active_workspace', coalesce(pg_catalog.to_jsonb(v_active_workspace), '{}'::jsonb),
    'workspace', coalesce(pg_catalog.to_jsonb(v_workspace), '{}'::jsonb),
    'space', coalesce(pg_catalog.to_jsonb(v_space), '{}'::jsonb),
    'list', coalesce(pg_catalog.to_jsonb(v_list), '{}'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------
-- 2) accept_workspace_invitation(p_token)
-- ---------------------------------------------------------------
create or replace function public.accept_workspace_invitation(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_token text := pg_catalog.btrim(p_token);
  v_email text;
  v_invitation public.invitations;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;
  if v_token is null or v_token = '' or pg_catalog.char_length(v_token) > 128 then
    raise exception 'Invitation token is required';
  end if;

  -- Prefer the authoritative auth.users email; fall back to the JWT claim.
  select pg_catalog.lower(pg_catalog.btrim(u.email))
  into v_email
  from auth.users u
  where u.id = v_user_id;

  v_email := pg_catalog.lower(pg_catalog.btrim(coalesce(v_email, auth.jwt() ->> 'email', '')));

  select i.* into v_invitation
  from public.invitations i
  where i.token = v_token
    and i.status = 'PENDING'
    and i.email = v_email
    and i.expires_at > pg_catalog.now()
  for update;

  if not found then
    raise exception 'Invitation not found, expired, or already accepted';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role, joined_at)
  values (v_invitation.workspace_id, v_user_id, v_invitation.role, pg_catalog.now())
  on conflict (workspace_id, user_id) do nothing;

  update public.invitations i
  set status = 'ACCEPTED', updated_at = pg_catalog.now()
  where i.id = v_invitation.id;

  update public.profiles p
  set active_workspace_id = v_invitation.workspace_id, updated_at = pg_catalog.now()
  where p.id = v_user_id;

  return pg_catalog.jsonb_build_object(
    'workspace_id', v_invitation.workspace_id,
    'role', v_invitation.role
  );
end;
$$;

-- ---------------------------------------------------------------
-- 3) create_workspace(p_name, p_description)
-- ---------------------------------------------------------------
create or replace function public.create_workspace(p_name text, p_description text)
returns public.workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text := pg_catalog.btrim(p_name);
  v_description text := nullif(pg_catalog.btrim(coalesce(p_description, '')), '');
  v_workspace public.workspaces;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;
  if v_name is null or v_name = '' then
    raise exception 'Workspace name is required';
  end if;
  if pg_catalog.char_length(v_name) > 200 then
    raise exception 'Workspace name is too long';
  end if;
  if v_description is not null and pg_catalog.char_length(v_description) > 2000 then
    raise exception 'Workspace description is too long';
  end if;

  insert into public.workspaces (id, name, description, created_by, created_at, updated_at)
  values (
    pg_catalog.gen_random_uuid(), v_name, v_description, v_user_id,
    pg_catalog.now(), pg_catalog.now()
  )
  returning * into v_workspace;

  insert into public.workspace_members (workspace_id, user_id, role, joined_at)
  values (v_workspace.id, v_user_id, 'ADMIN', pg_catalog.now())
  on conflict (workspace_id, user_id) do nothing;

  return v_workspace;
end;
$$;

-- ---------------------------------------------------------------
-- 4) set_active_workspace(p_workspace_id)
-- ---------------------------------------------------------------
create or replace function public.set_active_workspace(p_workspace_id uuid)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile public.profiles;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;
  if p_workspace_id is null then
    raise exception 'Workspace id is required';
  end if;

  if not exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id and wm.user_id = v_user_id
  ) then
    raise exception 'Not a member of this workspace';
  end if;

  -- Ensure a profile exists without creating any extra workspace: bootstrap
  -- sees the membership just validated and only upserts the profile.
  if not exists (select 1 from public.profiles p where p.id = v_user_id) then
    perform public.bootstrap_current_user();
  end if;

  update public.profiles p
  set active_workspace_id = p_workspace_id, updated_at = pg_catalog.now()
  where p.id = v_user_id
  returning * into v_profile;

  return v_profile;
end;
$$;

-- ---------------------------------------------------------------
-- 5) list_workspace_profiles(p_workspace_id)
--    The ONLY client-readable view of co-member profile fields. Direct SELECT
--    on public.profiles remains limited to the signed-in user's own row.
-- ---------------------------------------------------------------
create or replace function public.list_workspace_profiles(p_workspace_id uuid)
returns table (
  id uuid,
  email text,
  full_name text,
  avatar_url text,
  active_workspace_id uuid,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_workspace_id is null then
    raise exception 'Workspace id is required';
  end if;
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if not exists (
    select 1
    from public.workspace_members caller
    where caller.workspace_id = p_workspace_id
      and caller.user_id = auth.uid()
  ) then
    raise exception 'Not a member of this workspace';
  end if;

  return query
    select pr.id, pr.email, pr.full_name, pr.avatar_url,
           pr.active_workspace_id, pr.created_at, pr.updated_at
    from public.workspace_members wm
    join public.profiles pr on pr.id = wm.user_id
    where wm.workspace_id = p_workspace_id
    order by pr.full_name nulls last, pr.email nulls last, pr.id;
end;
$$;

-- ---------------------------------------------------------------
-- EXECUTE hygiene
-- ---------------------------------------------------------------
revoke all on function public.bootstrap_current_user() from public, anon, authenticated;
revoke all on function public.accept_workspace_invitation(text) from public, anon, authenticated;
revoke all on function public.create_workspace(text, text) from public, anon, authenticated;
revoke all on function public.set_active_workspace(uuid) from public, anon, authenticated;
revoke all on function public.list_workspace_profiles(uuid) from public, anon, authenticated;

grant execute on function public.bootstrap_current_user() to authenticated;
grant execute on function public.accept_workspace_invitation(text) to authenticated;
grant execute on function public.create_workspace(text, text) to authenticated;
grant execute on function public.set_active_workspace(uuid) to authenticated;
grant execute on function public.list_workspace_profiles(uuid) to authenticated;
