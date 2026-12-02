-- 0007_bootstrap_recovery_and_google_metadata.sql
-- Hardens bootstrap_current_user() for two real-world cases:
--   1. Google OAuth metadata often populates `name` / `picture` instead of
--      `full_name` / `avatar_url`. Support both identically to Email/Password.
--   2. Recover partially initialized accounts where a user has an active
--      workspace (with write permissions) that has 0 spaces or 0 lists, or an
--      orphaned workspace they created without a membership row.
--   Repeated calls remain 100% idempotent (0 extra rows when initialized).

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
  v_can_write boolean;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  -- Serialize concurrent first logins for the same auth user.
  perform pg_advisory_xact_lock(pg_catalog.hashtext(v_user_id::text), 1789);

  select pg_catalog.lower(pg_catalog.btrim(u.email)),
         coalesce(
           nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'full_name'), ''),
           nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'name'), '')
         ),
         coalesce(
           nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'avatar_url'), ''),
           nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'picture'), '')
         )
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

  -- Link pending invitations first.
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

  -- Recover orphaned workspaces created by this user that have zero members.
  insert into public.workspace_members (workspace_id, user_id, role, joined_at)
  select w.id, v_user_id, 'ADMIN', pg_catalog.now()
  from public.workspaces w
  where w.created_by = v_user_id
    and not exists (
      select 1 from public.workspace_members wm where wm.workspace_id = w.id
    )
  on conflict (workspace_id, user_id) do nothing;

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
  if v_workspace.id is null then
    v_workspace := v_active_workspace;
  end if;

  if v_active_workspace_id is not null then
    select exists (
      select 1
      from public.workspace_members wm
      where wm.workspace_id = v_active_workspace_id
        and wm.user_id = v_user_id
        and wm.role in ('ADMIN', 'MEMBER')
    ) into v_can_write;

    select * into v_space
    from public.spaces s
    where s.workspace_id = v_active_workspace_id
    order by s.created_at asc, s.id asc
    limit 1;

    if v_space.id is null and v_can_write then
      insert into public.spaces (
        id, workspace_id, name, description, is_private, icon_active_color, icon_name, created_at, updated_at
      )
      values (
        pg_catalog.gen_random_uuid(), v_active_workspace_id, 'Space', '', false, 'indigo-500', '',
        pg_catalog.now(), pg_catalog.now()
      )
      returning * into v_space;
    end if;

    if v_space.id is not null then
      select * into v_list
      from public.lists l
      where l.space_id = v_space.id
      order by l.created_at asc, l.id asc
      limit 1;

      if v_list.id is null and v_can_write then
        insert into public.lists (id, space_id, name, is_private, created_at, updated_at)
        values (pg_catalog.gen_random_uuid(), v_space.id, 'List', false, pg_catalog.now(), pg_catalog.now())
        returning * into v_list;
      end if;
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

revoke all on function public.bootstrap_current_user() from public, anon, authenticated;
grant execute on function public.bootstrap_current_user() to authenticated;
