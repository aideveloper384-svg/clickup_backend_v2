'use strict';

// Live verification for the hosted Supabase backend.
// Creates temporary users, exercises Auth/PostgREST, checks RLS boundaries,
// then deletes every test user (public rows cascade). No secrets are printed.

const { loadEnvironment, connectFromEnvironment } = require('./db');

const createdUserIds = [];
let client = null;
let url = '';
let apiKey = '';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertDenied(response, message) {
  const noRows = Array.isArray(response.data) && response.data.length === 0;
  assert(response.status >= 400 || response.status === 204 || noRows, message);
}

function info(message) {
  console.log(`  ${message}`);
}

function pass(message) {
  console.log(`PASS ${message}`);
}

function warn(message) {
  console.log(`WARN ${message}`);
}

async function request(path, options = {}) {
  const headers = {
    apikey: apiKey,
    ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...(options.prefer ? { Prefer: options.prefer } : {}),
    ...(options.headers ?? {}),
  };

  const response = await fetch(`${url}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    redirect: options.redirect ?? 'follow',
    signal: AbortSignal.timeout(20000),
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (_) {
      data = { raw: '[non-JSON response]' };
    }
  }
  return { status: response.status, headers: response.headers, data };
}

function rpcResult(response) {
  return Array.isArray(response.data) ? response.data[0] : response.data;
}

async function createTestUser(label, suffix) {
  const email = `${label}_${suffix}@example.invalid`;
  const password = `Verify-${suffix}-Aa1!`;

  const signup = await request('/auth/v1/signup', {
    method: 'POST',
    body: { email, password, data: { full_name: `${label} Verifier` } },
  });
  assert(
    signup.status === 200 && signup.data?.user?.id,
    'email/password signup did not return a user'
  );

  const user = signup.data.user;
  createdUserIds.push(user.id);

  let accessToken = signup.data.access_token;
  let refreshToken = signup.data.refresh_token;

  // With dashboard email confirmation enabled, signup has no session. Confirm
  // the throwaway user in the database, then sign in normally via Auth REST.
  if (!accessToken) {
    await client.query(
      `update auth.users
          set email_confirmed_at = coalesce(email_confirmed_at, now()),
              confirmed_at = coalesce(confirmed_at, now()),
              confirmation_token = ''
        where id = $1`,
      [user.id]
    );
    const signIn = await request('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email, password },
    });
    assert(
      signIn.status === 200 && signIn.data?.access_token,
      'email/password sign-in did not return a session'
    );
    accessToken = signIn.data.access_token;
    refreshToken = signIn.data.refresh_token;
  }

  assert(
    signup.data.user.email_confirmed_at || signup.data.access_token,
    'test user was not confirmed'
  );

  return { id: user.id, email, password, accessToken, refreshToken };
}

async function bootstrap(token, label) {
  const response = await request('/rest/v1/rpc/bootstrap_current_user', {
    method: 'POST',
    token,
    body: {},
  });
  assert(
    response.status === 200 && response.data && !response.data?.message,
    `${label} bootstrap failed`
  );
  return rpcResult(response);
}

async function ownershipCounts(userId) {
  const result = await client.query(
    `select
       (select count(*) from public.profiles where id = $1)::int as profiles,
       (select count(*) from public.workspaces where created_by = $1)::int as workspaces,
       (select count(*) from public.workspace_members where user_id = $1)::int as memberships,
       (select count(*) from public.spaces s
          join public.workspace_members wm on wm.workspace_id = s.workspace_id
         where wm.user_id = $1)::int as spaces,
       (select count(*) from public.lists l
          join public.spaces s on s.id = l.space_id
          join public.workspace_members wm on wm.workspace_id = s.workspace_id
         where wm.user_id = $1)::int as lists`,
    [userId]
  );
  const counts = result.rows[0];
  return `${counts.profiles}/${counts.workspaces}/${counts.memberships}/${counts.spaces}/${counts.lists}`;
}

async function verifyGoogleOAuth() {
  // A browser/Google account is required to finish the provider flow. We can
  // verify that Supabase accepts our redirect and starts the Google handshake.
  const response = await request(
    `/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(
      `${url}/auth/callback`
    )}`,
    { redirect: 'manual' }
  );
  const location = response.headers.get('location') ?? '';
  if (response.status < 300 || response.status > 399 || !location.includes('accounts.google.com')) {
    warn('Google OAuth did not start a redirect to Google; check that the provider is enabled.');
    return;
  }
  pass('Google OAuth authorization redirects to Google (browser completion not automated)');
}

async function run() {
  loadEnvironment();
  url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  apiKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
  assert(url && apiKey, 'Supabase public environment variables are required.');

  client = await connectFromEnvironment();
  assert(client, 'Unable to connect to the database with verified TLS.');

  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const userA = await createTestUser('verify_a', suffix);
  const userB = await createTestUser('verify_b', suffix);

  const refreshed = await request('/auth/v1/token?grant_type=refresh_token', {
    method: 'POST',
    body: { refresh_token: userA.refreshToken },
  });
  assert(refreshed.status === 200 && refreshed.data?.access_token, 'session refresh failed');
  pass('live email/password signup, sign-in, email confirmation state, and session refresh');

  const firstBootstrap = await bootstrap(userA.accessToken, 'first bootstrap');
  const countsBefore = await ownershipCounts(userA.id);
  const secondBootstrap = await bootstrap(userA.accessToken, 'second bootstrap');
  const countsAfter = await ownershipCounts(userA.id);
  assert(countsBefore === countsAfter, 'repeated bootstrap created duplicate rows');
  assert(
    firstBootstrap.active_workspace?.id === secondBootstrap.active_workspace?.id,
    'repeated bootstrap changed the active workspace'
  );
  pass(`idempotent bootstrap (profile/workspace/membership/space/list counts ${countsAfter})`);

  // Verify partial-account recovery (e.g. Google-style metadata + missing space/list)
  const partialUser = await createTestUser('verify_partial', suffix);
  await client.query(
    `update auth.users
        set raw_user_meta_data = jsonb_build_object('name', 'Google Style User', 'picture', 'https://example.invalid/avatar.png')
      where id = $1`,
    [partialUser.id]
  );
  const partialWs = await request('/rest/v1/rpc/create_workspace', {
    method: 'POST',
    token: partialUser.accessToken,
    body: { p_name: 'Partial Workspace', p_description: 'Missing space and list' },
  });
  assert(partialWs.status === 200 && partialWs.data?.id, 'partial workspace creation failed');
  const recoveredBootstrap = await bootstrap(partialUser.accessToken, 'partial recovery bootstrap');
  assert(
    recoveredBootstrap.profile?.full_name === 'Google Style User' &&
      recoveredBootstrap.space?.id &&
      recoveredBootstrap.list?.id,
    'bootstrap did not recover partially initialized account or Google metadata'
  );
  const recoveredCountsBefore = await ownershipCounts(partialUser.id);
  await bootstrap(partialUser.accessToken, 'partial recovery idempotency');
  const recoveredCountsAfter = await ownershipCounts(partialUser.id);
  assert(
    recoveredCountsBefore === recoveredCountsAfter && recoveredCountsAfter === '1/1/1/1/1',
    `partial recovery was not idempotent (${recoveredCountsBefore} -> ${recoveredCountsAfter})`
  );
  pass('partially initialized account recovery and Google metadata bootstrap');

  const activeWorkspaceId = String(firstBootstrap.active_workspace?.id ?? '');
  const spaceId = String(firstBootstrap.space?.id ?? '');
  const listId = String(firstBootstrap.list?.id ?? '');
  assert(activeWorkspaceId && spaceId && listId, 'bootstrap did not return a workspace, space, and list');

  const profileUpdate = await request(`/rest/v1/profiles?id=eq.${userA.id}`, {
    method: 'PATCH',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { full_name: 'Verified User' },
  });
  assert(profileUpdate.status === 200, 'profile update was denied for its owner');
  pass('owner profile update allowed by RLS');

  const taskCreate = await request('/rest/v1/tasks', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      list_id: listId,
      creator_id: userA.id,
      task_name: 'Verification task',
      details: 'Created by the live verification script',
      status: 'todo',
      priority: 'normal',
      time_estimate_minutes: 90,
    },
  });
  assert(
    taskCreate.status === 201 && taskCreate.data?.[0]?.id,
    'task insert was denied for a workspace member'
  );
  const taskId = String(taskCreate.data[0].id);

  const taskRead = await request(
    `/rest/v1/tasks?id=eq.${taskId}&select=task_name,status,time_estimate_minutes`,
    { token: userA.accessToken }
  );
  assert(
    taskRead.status === 200 && taskRead.data?.[0]?.task_name === 'Verification task',
    'owner could not read the newly created task'
  );

  const taskUpdate = await request(`/rest/v1/tasks?id=eq.${taskId}`, {
    method: 'PATCH',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { status: 'in_progress', details: 'Updated by the live verification script' },
  });
  assert(
    taskUpdate.status === 200 && taskUpdate.data?.[0]?.status === 'in_progress',
    'owner could not update the task'
  );

  const subtaskCreate = await request('/rest/v1/subtasks', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      task_id: taskId,
      name: 'Verification subtask',
      status: 'todo',
      priority: 'low',
      time_estimate_minutes: 15,
    },
  });
  assert(
    subtaskCreate.status === 201 && subtaskCreate.data?.[0]?.id,
    'subtask insert was denied for a workspace member'
  );
  const subtaskId = String(subtaskCreate.data[0].id);
  pass('core CRUD: owner task/subtask create, read, and update');

  const persisted = await client.query(
    `select t.status, t.details, t.time_estimate_minutes,
            (select count(*) from public.subtasks where id = $2)::int as subtask_count
       from public.tasks t where t.id = $1`,
    [taskId, subtaskId]
  );
  assert(
    persisted.rows[0]?.status === 'in_progress' && persisted.rows[0]?.subtask_count === 1,
    'CRUD changes were not persisted in Postgres'
  );
  pass('data persisted in hosted Postgres');

  const otherBootstrap = await bootstrap(userB.accessToken, 'other user bootstrap');
  const otherWorkspaceId = String(otherBootstrap.active_workspace?.id ?? '');
  assert(otherWorkspaceId !== activeWorkspaceId, 'test users unexpectedly shared a workspace');

  const otherTaskRead = await request(`/rest/v1/tasks?id=eq.${taskId}`, {
    token: userB.accessToken,
  });
  assert(
    otherTaskRead.status === 200 && Array.isArray(otherTaskRead.data) && otherTaskRead.data.length === 0,
    'another user could read a task outside their workspace'
  );

  const otherWorkspaceRead = await request(`/rest/v1/workspaces?id=eq.${activeWorkspaceId}`, {
    token: userB.accessToken,
  });
  assert(
    otherWorkspaceRead.status === 200 &&
      Array.isArray(otherWorkspaceRead.data) &&
      otherWorkspaceRead.data.length === 0,
    'another user could read a foreign workspace'
  );

  const otherSpaceRead = await request(`/rest/v1/spaces?id=eq.${spaceId}`, {
    token: userB.accessToken,
  });
  assert(
    otherSpaceRead.status === 200 &&
      Array.isArray(otherSpaceRead.data) &&
      otherSpaceRead.data.length === 0,
    'another user could read a foreign space'
  );

  const otherListRead = await request(`/rest/v1/lists?id=eq.${listId}`, {
    token: userB.accessToken,
  });
  assert(
    otherListRead.status === 200 &&
      Array.isArray(otherListRead.data) &&
      otherListRead.data.length === 0,
    'another user could read a foreign list'
  );

  const intrusiveSpaceInsert = await request('/rest/v1/spaces', {
    method: 'POST',
    token: userB.accessToken,
    prefer: 'return=representation',
    body: { workspace_id: activeWorkspaceId, name: 'Unauthorized Space' },
  });
  assertDenied(intrusiveSpaceInsert, 'another user could insert a space into a foreign workspace');

  const intrusiveListInsert = await request('/rest/v1/lists', {
    method: 'POST',
    token: userB.accessToken,
    prefer: 'return=representation',
    body: { space_id: spaceId, name: 'Unauthorized List' },
  });
  assertDenied(intrusiveListInsert, 'another user could insert a list into a foreign space');

  const otherProfileRead = await request(`/rest/v1/profiles?id=eq.${userA.id}`, {
    token: userB.accessToken,
  });
  assert(
    otherProfileRead.status === 200 &&
      Array.isArray(otherProfileRead.data) &&
      otherProfileRead.data.length === 0,
    'another user could read a profile directly'
  );

  const foreignProfiles = await request('/rest/v1/rpc/list_workspace_profiles', {
    method: 'POST',
    token: userB.accessToken,
    body: { p_workspace_id: activeWorkspaceId },
  });
  assertDenied(foreignProfiles, 'another user could list profiles from a foreign workspace');

  const selfAddAdmin = await request('/rest/v1/workspace_members', {
    method: 'POST',
    token: userB.accessToken,
    prefer: 'return=representation',
    body: { workspace_id: activeWorkspaceId, user_id: userB.id, role: 'ADMIN' },
  });
  assertDenied(selfAddAdmin, 'another user could add themselves as ADMIN');

  const selfJoin = await request('/rest/v1/workspace_members', {
    method: 'POST',
    token: userB.accessToken,
    prefer: 'return=representation',
    body: { workspace_id: activeWorkspaceId, user_id: userB.id, role: 'MEMBER' },
  });
  assertDenied(selfJoin, 'another user could join a workspace without an invitation');

  await request(`/rest/v1/tasks?id=eq.${taskId}`, {
    method: 'PATCH',
    token: userB.accessToken,
    body: { status: 'completed', details: 'unauthorized update' },
  });
  await request(`/rest/v1/tasks?id=eq.${taskId}`, {
    method: 'DELETE',
    token: userB.accessToken,
  });
  const intrusiveInsert = await request('/rest/v1/tasks', {
    method: 'POST',
    token: userB.accessToken,
    prefer: 'return=representation',
    body: {
      list_id: listId,
      creator_id: userB.id,
      task_name: 'Unauthorized task',
      status: 'todo',
    },
  });
  assert(intrusiveInsert.status >= 400, 'another user could insert into a foreign workspace');

  const unchanged = await client.query(
    `select t.status, t.details,
            (select count(*) from public.tasks where task_name = 'Unauthorized task')::int as unauthorized_count
       from public.tasks t where t.id = $1`,
    [taskId]
  );
  assert(
    unchanged.rows[0]?.status === 'in_progress' &&
      unchanged.rows[0]?.details === 'Updated by the live verification script' &&
      unchanged.rows[0]?.unauthorized_count === 0,
    'cross-user RLS denial did not hold'
  );

  const anonRead = await request(`/rest/v1/tasks?id=eq.${taskId}`);
  assert(
    anonRead.status >= 400 ||
      (Array.isArray(anonRead.data) && anonRead.data.length === 0),
    'anonymous client could read task data'
  );

  const anonInsert = await request('/rest/v1/tasks', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      list_id: listId,
      creator_id: userA.id,
      task_name: 'Anonymous task',
      status: 'todo',
    },
  });
  assertDenied(anonInsert, 'anonymous client could insert task data');

  const anonDeleteAccount = await request('/rest/v1/rpc/delete_current_user', {
    method: 'POST',
    body: {},
  });
  assertDenied(anonDeleteAccount, 'anonymous client could call self-service account deletion');
  pass('cross-user and anonymous RLS allow/deny behavior');

  const hierarchyIds = await verifyHierarchyAndLifecycleOutsideRls({
    userA,
    userB,
    activeWorkspaceId,
    spaceId,
    listId,
    taskId,
  });

  const addMember = await request('/rest/v1/workspace_members', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { workspace_id: activeWorkspaceId, user_id: userB.id, role: 'MEMBER' },
  });
  assert(
    addMember.status === 201 && addMember.data?.[0]?.id,
    'workspace ADMIN could not add a member'
  );
  const bMembershipId = String(addMember.data[0].id);
  const aMembership = await client.query(
    'select id from public.workspace_members where workspace_id = $1 and user_id = $2',
    [activeWorkspaceId, userA.id]
  );
  const aMembershipId = String(aMembership.rows[0]?.id ?? '');
  assert(aMembershipId, 'bootstrap did not create an ADMIN membership');

  const memberPromote = await request(`/rest/v1/workspace_members?id=eq.${bMembershipId}`, {
    method: 'PATCH',
    token: userB.accessToken,
    prefer: 'return=representation',
    body: { role: 'ADMIN' },
  });
  assertDenied(memberPromote, 'a non-admin member could promote themselves to ADMIN');

  const memberDeleteOther = await request(`/rest/v1/workspace_members?id=eq.${aMembershipId}`, {
    method: 'DELETE',
    token: userB.accessToken,
    prefer: 'return=representation',
  });
  assertDenied(memberDeleteOther, 'a non-admin member could remove another membership');

  const memberDeleteWorkspace = await request(`/rest/v1/workspaces?id=eq.${activeWorkspaceId}`, {
    method: 'DELETE',
    token: userB.accessToken,
    prefer: 'return=representation',
  });
  assertDenied(memberDeleteWorkspace, 'a non-admin member could delete the workspace');

  const lastAdminDelete = await request(`/rest/v1/workspace_members?id=eq.${aMembershipId}`, {
    method: 'DELETE',
    token: userA.accessToken,
    prefer: 'return=representation',
  });
  assert(
    lastAdminDelete.status >= 400,
    'the last ADMIN membership could be removed directly'
  );
  pass('member management restricted to ADMIN; last-ADMIN guard retained');

  await verifyIntraWorkspacePrivacyAndCleanup({
    userA,
    userB,
    hierarchyIds,
  });

  const subtaskDelete = await request(`/rest/v1/subtasks?id=eq.${subtaskId}`, {
    method: 'DELETE',
    token: userA.accessToken,
  });
  const taskDelete = await request(`/rest/v1/tasks?id=eq.${taskId}`, {
    method: 'DELETE',
    token: userA.accessToken,
  });
  const remaining = await client.query(
    'select (select count(*) from public.tasks where id = $1)::int as tasks, (select count(*) from public.subtasks where id = $2)::int as subtasks',
    [taskId, subtaskId]
  );
  assert(
    subtaskDelete.status < 400 &&
      taskDelete.status < 400 &&
      remaining.rows[0]?.tasks === 0 &&
      remaining.rows[0]?.subtasks === 0,
    'owner delete was denied or records were not removed'
  );
  pass('core CRUD: delete and persistence');

  await verifyGoogleOAuth();

  const logout = await request('/auth/v1/logout', {
    method: 'POST',
    token: userA.accessToken,
    body: {},
  });
  assert(logout.status < 400, 'logout failed');
  pass('logout endpoint');

  const userC = await createTestUser('verify_c', suffix);
  const userCBootstrap = await bootstrap(userC.accessToken, 'self-delete user bootstrap');
  assert(userCBootstrap.active_workspace?.id, 'self-delete user bootstrap had no workspace');
  const selfDelete = await request('/rest/v1/rpc/delete_current_user', {
    method: 'POST',
    token: userC.accessToken,
    body: {},
  });
  assert(
    selfDelete.status === 200 && selfDelete.data === true,
    'self-service account deletion failed'
  );
  const selfDeleteState = await client.query(
    `select
       (select count(*) from auth.users where id = $1)::int as deleted_user,
       (select count(*) from public.profiles where id = $1)::int as deleted_profile,
       (select count(*) from public.workspaces where created_by = $1)::int as orphan_workspaces,
       (select count(*) from auth.users where id = $2)::int as other_user`,
    [userC.id, userA.id]
  );
  assert(
    selfDeleteState.rows[0].deleted_user === 0 &&
      selfDeleteState.rows[0].deleted_profile === 0 &&
      selfDeleteState.rows[0].orphan_workspaces === 0 &&
      selfDeleteState.rows[0].other_user === 1,
    'self-service deletion removed the wrong records'
  );
  const deletedIndex = createdUserIds.indexOf(userC.id);
  if (deletedIndex >= 0) createdUserIds.splice(deletedIndex, 1);
  pass('self-service account deletion removes only the caller and their sole-member workspace');
}

async function verifyHierarchyAndLifecycleOutsideRls({
  userA,
  userB,
  activeWorkspaceId,
  spaceId,
  listId,
  taskId,
}) {
  const folderRes = await request('/rest/v1/folders', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { space_id: spaceId, name: 'Product Folder', color: 'indigo-500', position: 0 },
  });
  assert(folderRes.status === 201 && folderRes.data?.[0]?.id, 'folder insert failed');
  const folderId = String(folderRes.data[0].id);

  const subfolderRes = await request('/rest/v1/folders', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      space_id: spaceId,
      parent_folder_id: folderId,
      name: 'Backend Subfolder',
      color: 'emerald-500',
      position: 1,
    },
  });
  assert(
    subfolderRes.status === 201 && subfolderRes.data?.[0]?.parent_folder_id === folderId,
    'subfolder insert failed'
  );
  const subfolderId = String(subfolderRes.data[0].id);

  const folderListRes = await request('/rest/v1/lists', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      space_id: spaceId,
      folder_id: subfolderId,
      name: 'Subfolder List',
      priority: 'high',
      info: 'Sprint metadata',
    },
  });
  assert(
    folderListRes.status === 201 && folderListRes.data?.[0]?.folder_id === subfolderId,
    'list inside subfolder insert failed'
  );
  const folderListId = String(folderListRes.data[0].id);

  const folderlessListRes = await request('/rest/v1/lists', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { space_id: spaceId, name: 'Folderless Backlog', priority: 'normal' },
  });
  assert(
    folderlessListRes.status === 201 && !folderlessListRes.data?.[0]?.folder_id,
    'folderless list insert failed'
  );
  const folderlessListId = String(folderlessListRes.data[0].id);

  const statusRes = await request('/rest/v1/custom_statuses', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      workspace_id: activeWorkspaceId,
      name: 'In QA',
      status_group: 'active',
      color: '#ec4899',
      position: 5,
    },
  });
  assert(statusRes.status === 201 && statusRes.data?.[0]?.id, 'custom status insert failed');
  const customStatusId = String(statusRes.data[0].id);

  const tagRes = await request('/rest/v1/tags', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { workspace_id: activeWorkspaceId, name: 'Security', color: '#3b82f6' },
  });
  assert(tagRes.status === 201 && tagRes.data?.[0]?.id, 'tag insert failed');
  const tagId = String(tagRes.data[0].id);

  const task1Res = await request('/rest/v1/tasks', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      list_id: folderListId,
      creator_id: userA.id,
      task_name: 'Lifecycle Task 1',
      status: 'in_progress',
      status_id: customStatusId,
      status_group: 'active',
      status_label: 'In QA',
      duration_minutes: 90,
      recurrence_rule: 'weekly',
    },
  });
  assert(
    task1Res.status === 201 && /^CU-\d+$/.test(String(task1Res.data?.[0]?.custom_id || '')),
    'task custom_id generation failed'
  );
  const lifecycleTaskId = String(task1Res.data[0].id);

  const privateTaskRes = await request('/rest/v1/tasks', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      list_id: listId,
      creator_id: userA.id,
      task_name: 'Private Executive Task',
      status: 'todo',
      is_private: true,
    },
  });
  assert(
    privateTaskRes.status === 201 && privateTaskRes.data?.[0]?.is_private === true,
    'private task insert failed'
  );
  const privateTaskId = String(privateTaskRes.data[0].id);

  const timlRes = await request('/rest/v1/task_lists', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { task_id: lifecycleTaskId, list_id: folderlessListId, is_primary: false },
  });
  assert(timlRes.status === 201, 'TIML task_lists secondary link failed');

  const taskTagRes = await request('/rest/v1/task_tags', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { task_id: lifecycleTaskId, tag_id: tagId },
  });
  assert(taskTagRes.status === 201, 'task_tags link failed');

  const watcherRes = await request('/rest/v1/task_watchers', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { task_id: lifecycleTaskId, user_id: userA.id },
  });
  assert(watcherRes.status === 201, 'task_watchers insert failed');

  const checklistRes = await request('/rest/v1/checklists', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { task_id: lifecycleTaskId, name: 'Release Checklist', position: 0 },
  });
  assert(checklistRes.status === 201 && checklistRes.data?.[0]?.id, 'checklist insert failed');
  const checklistId = String(checklistRes.data[0].id);

  const checklistItemRes = await request('/rest/v1/checklist_items', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { checklist_id: checklistId, content: 'Verify RLS policies', position: 0 },
  });
  assert(checklistItemRes.status === 201, 'checklist_items insert failed');

  const tplRes = await request('/rest/v1/checklist_templates', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      workspace_id: activeWorkspaceId,
      name: 'QA Template',
      items: ['Typecheck', 'Migrate check'],
      created_by: userA.id,
    },
  });
  assert(tplRes.status === 201 && tplRes.data?.[0]?.id, 'checklist_templates insert failed');
  const templateId = String(tplRes.data[0].id);

  const parentSubRes = await request('/rest/v1/subtasks', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { task_id: lifecycleTaskId, name: 'Parent Subtask', status: 'todo', time_estimate_minutes: 30 },
  });
  assert(parentSubRes.status === 201 && parentSubRes.data?.[0]?.id, 'parent subtask insert failed');
  const parentSubId = String(parentSubRes.data[0].id);

  const nestedSubRes = await request('/rest/v1/subtasks', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      task_id: lifecycleTaskId,
      parent_subtask_id: parentSubId,
      name: 'Child Subtask',
      status: 'todo',
      time_estimate_minutes: 15,
    },
  });
  assert(
    nestedSubRes.status === 201 && nestedSubRes.data?.[0]?.parent_subtask_id === parentSubId,
    'nested subtask insert failed'
  );

  const favRes = await request('/rest/v1/favorites', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      workspace_id: activeWorkspaceId,
      user_id: userA.id,
      entity_type: 'folder',
      entity_id: folderId,
      label: 'Product Folder',
    },
  });
  assert(favRes.status === 201 && favRes.data?.[0]?.id, 'favorite insert failed');
  const favoriteId = String(favRes.data[0].id);

  const recRes = await request('/rest/v1/recents', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      workspace_id: activeWorkspaceId,
      user_id: userA.id,
      entity_type: 'list',
      entity_id: folderListId,
      label: 'Subfolder List',
    },
  });
  assert(recRes.status === 201 && recRes.data?.[0]?.id, 'recent insert failed');

  const secRes = await request('/rest/v1/sidebar_sections', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { workspace_id: activeWorkspaceId, user_id: userA.id, name: 'Focus' },
  });
  assert(secRes.status === 201 && secRes.data?.[0]?.id, 'sidebar section insert failed');
  const sectionId = String(secRes.data[0].id);

  const secItemRes = await request('/rest/v1/sidebar_section_items', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { section_id: sectionId, entity_type: 'list', entity_id: folderListId },
  });
  assert(secItemRes.status === 201, 'sidebar section item insert failed');

  // Archive + restore round-trip on lifecycleTaskId
  const archRes = await request(`/rest/v1/tasks?id=eq.${lifecycleTaskId}`, {
    method: 'PATCH',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { archived_at: new Date().toISOString() },
  });
  assert(archRes.status === 200 && Boolean(archRes.data?.[0]?.archived_at), 'task archive failed');
  const restoreRes = await request(`/rest/v1/tasks?id=eq.${lifecycleTaskId}`, {
    method: 'PATCH',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { archived_at: null },
  });
  assert(restoreRes.status === 200 && restoreRes.data?.[0]?.archived_at === null, 'task restore failed');
  pass('0008 hierarchy & task lifecycle CRUD (folders, subfolders, custom IDs, checklists, TIML, archive/restore)');

  // Two-user outsider RLS denial across all 0008 tables
  for (const path of [
    `/rest/v1/folders?id=eq.${folderId}`,
    `/rest/v1/custom_statuses?id=eq.${customStatusId}`,
    `/rest/v1/tags?id=eq.${tagId}`,
    `/rest/v1/task_tags?task_id=eq.${lifecycleTaskId}`,
    `/rest/v1/task_watchers?task_id=eq.${lifecycleTaskId}`,
    `/rest/v1/checklists?id=eq.${checklistId}`,
    `/rest/v1/checklist_items?checklist_id=eq.${checklistId}`,
    `/rest/v1/checklist_templates?id=eq.${templateId}`,
    `/rest/v1/favorites?id=eq.${favoriteId}`,
    `/rest/v1/recents?workspace_id=eq.${activeWorkspaceId}`,
    `/rest/v1/sidebar_sections?id=eq.${sectionId}`,
    `/rest/v1/sidebar_section_items?section_id=eq.${sectionId}`,
    `/rest/v1/task_lists?task_id=eq.${lifecycleTaskId}`,
  ]) {
    const r = await request(path, { token: userB.accessToken });
    assert(
      r.status === 200 && Array.isArray(r.data) && r.data.length === 0,
      `outsider could read protected 0008 table row: ${path}`
    );
  }

  assertDenied(
    await request('/rest/v1/folders', {
      method: 'POST',
      token: userB.accessToken,
      body: { space_id: spaceId, name: 'Intruder Folder' },
    }),
    'outsider could insert folder into foreign space'
  );
  assertDenied(
    await request('/rest/v1/tags', {
      method: 'POST',
      token: userB.accessToken,
      body: { workspace_id: activeWorkspaceId, name: 'IntruderTag' },
    }),
    'outsider could insert tag into foreign workspace'
  );
  assertDenied(
    await request('/rest/v1/checklists', {
      method: 'POST',
      token: userB.accessToken,
      body: { task_id: taskId, name: 'Intruder Checklist' },
    }),
    'outsider could insert checklist onto foreign task'
  );
  pass('cross-user RLS isolation across all 0008 hierarchy & lifecycle tables');

  await verifyTaskDetailCollaboration({
    userA,
    userB,
    activeWorkspaceId,
    listId,
    taskId,
    lifecycleTaskId,
  });

  return {
    folderId,
    subfolderId,
    folderListId,
    folderlessListId,
    customStatusId,
    tagId,
    lifecycleTaskId,
    privateTaskId,
    favoriteId,
    sectionId,
    templateId,
  };
}

async function storageRequest(pathname, options = {}) {
  const response = await fetch(`${url}${pathname}`, {
    method: options.method || 'GET',
    headers: {
      apikey: apiKey,
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.contentType ? { 'Content-Type': options.contentType } : {}),
    },
    body: options.body,
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (_) {
      data = text;
    }
  }
  return { status: response.status, data };
}

async function verifyTaskDetailCollaboration({
  userA,
  userB,
  activeWorkspaceId,
  listId,
  taskId,
  lifecycleTaskId,
}) {
  const visibleField = await request('/rest/v1/custom_field_definitions', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      workspace_id: activeWorkspaceId,
      list_id: listId,
      name: 'Points',
      field_type: 'number',
      config: {},
      position: 1,
    },
  });
  assert(visibleField.status === 201 && visibleField.data?.[0]?.id, 'custom field insert failed');
  const visibleFieldId = String(visibleField.data[0].id);

  const hiddenField = await request('/rest/v1/custom_field_definitions', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      workspace_id: activeWorkspaceId,
      name: 'Executive Note',
      field_type: 'text',
      hide_from_guests: true,
      config: {},
      position: 2,
    },
  });
  assert(hiddenField.status === 201 && hiddenField.data?.[0]?.id, 'hidden custom field insert failed');
  const hiddenFieldId = String(hiddenField.data[0].id);

  const badFormula = await request('/rest/v1/custom_field_definitions', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      workspace_id: activeWorkspaceId,
      name: 'Unsafe',
      field_type: 'formula',
      config: { expression: 'eval(1)' },
    },
  });
  assert(badFormula.status >= 400, 'invalid formula was stored');

  const valueRes = await request('/rest/v1/custom_field_values', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { field_id: visibleFieldId, task_id: taskId, value: 5 },
  });
  assert(valueRes.status === 201, 'custom field value insert failed');

  const commentRes = await request('/rest/v1/comments', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      workspace_id: activeWorkspaceId,
      task_id: taskId,
      author_id: userA.id,
      body_html: '<script>alert(1)</script><b onclick="alert(1)">kept</b>',
      body_text: 'kept',
    },
  });
  assert(commentRes.status === 201, 'comment insert failed');
  const storedHtml = String(commentRes.data?.[0]?.body_html || '');
  assert(!storedHtml.toLowerCase().includes('<script'), 'comment XSS was stored');
  assert(!storedHtml.toLowerCase().includes('onclick'), 'comment event handler was stored');
  assert(storedHtml.includes('<b>kept</b>') || storedHtml.includes('kept'), 'safe comment text was removed');

  const scheduledDenied = await request('/rest/v1/comments', {
    method: 'POST',
    token: userA.accessToken,
    body: {
      workspace_id: activeWorkspaceId,
      task_id: taskId,
      author_id: userA.id,
      body_html: '<p>Later</p>',
      body_text: 'Later',
      scheduled_send_at: '2026-12-31T00:00:00.000Z',
    },
  });
  assert(scheduledDenied.status >= 400, 'free plan stored a scheduled comment');

  await client.query(`update public.workspaces set plan = 'unlimited' where id = $1`, [
    activeWorkspaceId,
  ]);
  const scheduledOk = await request('/rest/v1/comments', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      workspace_id: activeWorkspaceId,
      task_id: taskId,
      author_id: userA.id,
      body_html: '<p>Later</p>',
      body_text: 'Later',
      scheduled_send_at: '2026-12-31T00:00:00.000Z',
    },
  });
  assert(scheduledOk.status === 201 && !scheduledOk.data?.[0]?.sent_at, 'scheduled comment was not stored');
  await client.query(`update public.workspaces set plan = 'free' where id = $1`, [activeWorkspaceId]);

  const cycle = await request('/rest/v1/task_dependencies', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      workspace_id: activeWorkspaceId,
      source_task_id: taskId,
      target_task_id: lifecycleTaskId,
      relation_type: 'blocking',
      created_by: userA.id,
    },
  });
  assert(cycle.status === 201, 'blocking dependency insert failed');
  const cycleDenied = await request('/rest/v1/task_dependencies', {
    method: 'POST',
    token: userA.accessToken,
    body: {
      workspace_id: activeWorkspaceId,
      source_task_id: lifecycleTaskId,
      target_task_id: taskId,
      relation_type: 'blocking',
      created_by: userA.id,
    },
  });
  assert(cycleDenied.status >= 400, 'circular dependency was stored');

  const parentRes = await request('/rest/v1/tasks', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      list_id: listId,
      creator_id: userA.id,
      task_name: 'Parent Dates',
      status: 'todo',
      due_date: '2026-12-10T00:00:00.000Z',
    },
  });
  assert(parentRes.status === 201 && parentRes.data?.[0]?.id, 'parent task insert failed');
  const parentId = String(parentRes.data[0].id);
  const childRes = await request('/rest/v1/tasks', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      list_id: listId,
      creator_id: userA.id,
      parent_task_id: parentId,
      task_name: 'Child Dates',
      status: 'todo',
      due_date: '2026-12-08T00:00:00.000Z',
    },
  });
  assert(childRes.status === 201 && childRes.data?.[0]?.id, 'child task insert failed');
  const childId = String(childRes.data[0].id);
  const shrink = await request(`/rest/v1/tasks?id=eq.${parentId}`, {
    method: 'PATCH',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: { due_date: '2026-12-04T00:00:00.000Z' },
  });
  assert(shrink.status === 200, 'parent due date update failed');
  const childRead = await request(`/rest/v1/tasks?id=eq.${childId}&select=due_date`, {
    token: userA.accessToken,
  });
  assert(
    String(childRead.data?.[0]?.due_date || '').startsWith('2026-12-04'),
    'parent due date did not remap the subtask'
  );

  const objectPath = `${activeWorkspaceId}/${taskId}/note-1/hello.txt`;
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
  const upload = await storageRequest(`/storage/v1/object/task-attachments/${encodedPath}`, {
    method: 'POST',
    token: userA.accessToken,
    contentType: 'text/plain',
    body: 'hello storage',
  });
  assert(upload.status === 200, 'private attachment upload failed');
  const attachmentRes = await request('/rest/v1/attachments', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      workspace_id: activeWorkspaceId,
      task_id: taskId,
      storage_path: objectPath,
      file_name: 'hello.txt',
      mime_type: 'text/plain',
      size_bytes: 13,
      uploaded_by: userA.id,
    },
  });
  assert(attachmentRes.status === 201 && attachmentRes.data?.[0]?.id, 'attachment metadata insert failed');
  const attachmentId = String(attachmentRes.data[0].id);

  const outsiderSign = await storageRequest(`/storage/v1/object/sign/task-attachments/${encodedPath}`, {
    method: 'POST',
    token: userB.accessToken,
    contentType: 'application/json',
    body: JSON.stringify({ expiresIn: 60 }),
  });
  assert(outsiderSign.status >= 400, 'outsider signed a private storage path');
  const ownerSign = await storageRequest(`/storage/v1/object/sign/task-attachments/${encodedPath}`, {
    method: 'POST',
    token: userA.accessToken,
    contentType: 'application/json',
    body: JSON.stringify({ expiresIn: 60 }),
  });
  assert(ownerSign.status === 200, 'member could not sign a storage path');

  for (const path of [
    `/rest/v1/comments?task_id=eq.${taskId}`,
    `/rest/v1/custom_field_definitions?id=eq.${visibleFieldId}`,
    `/rest/v1/custom_field_values?task_id=eq.${taskId}`,
    `/rest/v1/task_dependencies?source_task_id=eq.${taskId}`,
    `/rest/v1/attachments?id=eq.${attachmentId}`,
    `/rest/v1/task_activity?task_id=eq.${taskId}`,
  ]) {
    const read = await request(path, { token: userB.accessToken });
    assert(
      read.status === 200 && Array.isArray(read.data) && read.data.length === 0,
      `outsider could read ${path}`
    );
  }

  const secretName = `InboxSecret ${Date.now()}`;
  const secretTask = await request('/rest/v1/tasks', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      list_id: listId,
      creator_id: userA.id,
      task_name: secretName,
      status: 'todo',
    },
  });
  assert(secretTask.status === 201 && secretTask.data?.[0]?.id, 'secret task insert failed');
  const secretTaskId = secretTask.data[0].id;
  const outsiderTask = await request(
    `/rest/v1/tasks?task_name=eq.${encodeURIComponent(secretName)}&select=task_name`,
    { token: userB.accessToken }
  );
  const outsiderInbox = await request(
    `/rest/v1/inbox_items?select=title&title=eq.${encodeURIComponent(secretName)}`,
    { token: userB.accessToken }
  );
  assert(
    outsiderTask.status === 200 && Array.isArray(outsiderTask.data) && outsiderTask.data.length === 0,
    'outsider search returned another workspace task'
  );
  assert(
    outsiderInbox.status === 200 && Array.isArray(outsiderInbox.data) && outsiderInbox.data.length === 0,
    'outsider inbox returned another workspace title'
  );

  await client.query(
    `insert into public.workspace_members (workspace_id, user_id, role)
     values ($1, $2, 'MEMBER')`,
    [activeWorkspaceId, userB.id]
  );
  const assignment = await request('/rest/v1/task_assignees', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=minimal',
    body: { task_id: secretTaskId, user_id: userB.id },
  });
  assert(assignment.status === 201 || assignment.status === 204, 'assignment insert failed');
  const dueChange = await request(`/rest/v1/tasks?id=eq.${secretTaskId}`, {
    method: 'PATCH',
    token: userA.accessToken,
    prefer: 'return=minimal',
    body: { due_date: '2026-12-20T12:00:00.000Z' },
  });
  assert(dueChange.status === 204 || dueChange.status === 200, 'due date update failed');
  const mention = await request('/rest/v1/comments', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=minimal',
    body: {
      workspace_id: activeWorkspaceId,
      task_id: secretTaskId,
      author_id: userA.id,
      body_html: `<p>@[user:${userB.id}:Teammate]</p>`,
      body_text: `@[user:${userB.id}:Teammate]`,
    },
  });
  assert(mention.status === 201 || mention.status === 204, 'mention comment failed');
  const memberInbox = await request(
    `/rest/v1/inbox_items?workspace_id=eq.${activeWorkspaceId}&select=id,kind,title,read_at`,
    { token: userB.accessToken }
  );
  assert(memberInbox.status === 200 && Array.isArray(memberInbox.data), 'member inbox read failed');
  const titles = memberInbox.data.map((row) => String(row.title));
  assert(titles.some((title) => title.includes(secretName) && title.startsWith('Assigned')), 'assignment inbox missing');
  assert(titles.some((title) => title.includes(secretName) && title.startsWith('Due date')), 'due date inbox missing');
  assert(titles.some((title) => title.includes(secretName) && title.startsWith('Mention')), 'mention inbox missing');
  const marked = await request(`/rest/v1/inbox_items?id=eq.${memberInbox.data[0].id}`, {
    method: 'PATCH',
    token: userB.accessToken,
    prefer: 'return=representation',
    body: { read_at: new Date().toISOString() },
  });
  assert(marked.status === 200 && marked.data?.[0]?.read_at, 'inbox read state did not persist');
  await client.query(
    `delete from public.workspace_members where workspace_id = $1 and user_id = $2`,
    [activeWorkspaceId, userB.id]
  );
  pass('search and inbox stay inside the workspace and record read state');

  await client.query(
    `insert into public.workspace_members (workspace_id, user_id, role)
     values ($1, $2, 'GUEST')`,
    [activeWorkspaceId, userB.id]
  );
  const guestVisible = await request(`/rest/v1/custom_field_definitions?id=eq.${visibleFieldId}`, {
    token: userB.accessToken,
  });
  const guestHidden = await request(`/rest/v1/custom_field_definitions?id=eq.${hiddenFieldId}`, {
    token: userB.accessToken,
  });
  assert(guestVisible.status === 200 && guestVisible.data?.length === 1, 'guest could not read a visible field');
  assert(
    guestHidden.status === 200 && Array.isArray(guestHidden.data) && guestHidden.data.length === 0,
    'guest could read a hidden field'
  );
  await client.query(
    `delete from public.workspace_members where workspace_id = $1 and user_id = $2`,
    [activeWorkspaceId, userB.id]
  );

  const removed = await storageRequest(`/storage/v1/object/task-attachments/${encodedPath}`, {
    method: 'DELETE',
    token: userA.accessToken,
  });
  assert(removed.status === 200, 'storage object delete failed');
  const metaDelete = await request(`/rest/v1/attachments?id=eq.${attachmentId}`, {
    method: 'DELETE',
    token: userA.accessToken,
  });
  assert(metaDelete.status === 204 || metaDelete.status === 200, 'attachment metadata delete failed');
  const leftover = await request(`/rest/v1/attachments?id=eq.${attachmentId}`, {
    token: userA.accessToken,
  });
  assert(Array.isArray(leftover.data) && leftover.data.length === 0, 'attachment metadata remained');
  pass('task detail collaboration: formulas, cycles, XSS, entitlements, RLS, storage cleanup');

  const savedView = await request('/rest/v1/saved_views', {
    method: 'POST',
    token: userA.accessToken,
    prefer: 'return=representation',
    body: {
      workspace_id: activeWorkspaceId,
      list_id: listId,
      name: 'Board order',
      view_type: 'board',
      filters: { status: 'In Progress', priority: '', search: '' },
      sort_field: 'position',
      sort_direction: 'asc',
      group_by: 'status',
      created_by: userA.id,
    },
  });
  assert(savedView.status === 201 && savedView.data?.[0]?.id, 'saved view insert failed');
  const outsiderViews = await request(`/rest/v1/saved_views?list_id=eq.${listId}`, {
    token: userB.accessToken,
  });
  assert(
    outsiderViews.status === 200 && Array.isArray(outsiderViews.data) && outsiderViews.data.length === 0,
    'outsider read saved views'
  );
  const ownerViews = await request(`/rest/v1/saved_views?id=eq.${savedView.data[0].id}`, {
    token: userA.accessToken,
  });
  assert(ownerViews.status === 200 && ownerViews.data?.length === 1, 'owner could not read saved view');
  pass('saved views persist for members and stay hidden from outsiders');
}

async function verifyIntraWorkspacePrivacyAndCleanup({ userA, userB, hierarchyIds }) {
  // Now userB is a MEMBER of activeWorkspaceId: public folder/tag are visible,
  // but private task and personal favorites/recents/sections remain isolated.
  const sharedFolderRead = await request(`/rest/v1/folders?id=eq.${hierarchyIds.folderId}`, {
    token: userB.accessToken,
  });
  assert(
    sharedFolderRead.status === 200 && sharedFolderRead.data?.length === 1,
    'workspace member could not read workspace folder'
  );

  const privateTaskRead = await request(`/rest/v1/tasks?id=eq.${hierarchyIds.privateTaskId}`, {
    token: userB.accessToken,
  });
  assert(
    privateTaskRead.status === 200 && Array.isArray(privateTaskRead.data) && privateTaskRead.data.length === 0,
    'workspace member could read another user private task'
  );

  const otherFavRead = await request(`/rest/v1/favorites?id=eq.${hierarchyIds.favoriteId}`, {
    token: userB.accessToken,
  });
  assert(
    otherFavRead.status === 200 && Array.isArray(otherFavRead.data) && otherFavRead.data.length === 0,
    'workspace member could read another user favorites'
  );

  const otherSecRead = await request(`/rest/v1/sidebar_sections?id=eq.${hierarchyIds.sectionId}`, {
    token: userB.accessToken,
  });
  assert(
    otherSecRead.status === 200 && Array.isArray(otherSecRead.data) && otherSecRead.data.length === 0,
    'workspace member could read another user sidebar sections'
  );
  const sharedComment = await request('/rest/v1/comments?select=id', {
    token: userB.accessToken,
  });
  assert(
    sharedComment.status === 200 && Array.isArray(sharedComment.data) && sharedComment.data.length >= 1,
    'workspace member could not read task comments'
  );
  pass('intra-workspace private task & personal sidebar item isolation');

  // Cleanup temporary 0008 rows created by userA
  for (const path of [
    `/rest/v1/tasks?id=eq.${hierarchyIds.privateTaskId}`,
    `/rest/v1/tasks?id=eq.${hierarchyIds.lifecycleTaskId}`,
    `/rest/v1/lists?id=eq.${hierarchyIds.folderListId}`,
    `/rest/v1/lists?id=eq.${hierarchyIds.folderlessListId}`,
    `/rest/v1/folders?id=eq.${hierarchyIds.subfolderId}`,
    `/rest/v1/folders?id=eq.${hierarchyIds.folderId}`,
    `/rest/v1/custom_statuses?id=eq.${hierarchyIds.customStatusId}`,
    `/rest/v1/tags?id=eq.${hierarchyIds.tagId}`,
    `/rest/v1/checklist_templates?id=eq.${hierarchyIds.templateId}`,
    `/rest/v1/favorites?id=eq.${hierarchyIds.favoriteId}`,
    `/rest/v1/sidebar_sections?id=eq.${hierarchyIds.sectionId}`,
  ]) {
    await request(path, { method: 'DELETE', token: userA.accessToken });
  }
}

async function cleanup() {
  if (!client || createdUserIds.length === 0) return;

  // Remove test-owned workspaces first so membership cascade cleanup does not
  // trip the "last ADMIN" guard for a workspace that still exists.
  try {
    await client.query('delete from public.workspaces where created_by = any($1::uuid[])', [
      createdUserIds,
    ]);
  } catch (_) {
    warn('temporary workspace cleanup failed');
  }

  for (const userId of createdUserIds) {
    try {
      await client.query('delete from auth.users where id = $1', [userId]);
    } catch (_) {
      warn('temporary test user cleanup failed');
    }
  }
  try {
    await client.end();
  } catch (_) {
    // Already disconnected.
  }
}

(async () => {
  try {
    await run();
    console.log('All live Supabase checks passed.');
  } catch (error) {
    console.error(`Verification failed: ${error && error.message ? error.message : 'unknown error'}`);
    process.exitCode = 1;
  } finally {
    await cleanup();
  }
})();
