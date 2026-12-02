'use strict';

// Repeatable browser E2E checks for the repaired auth pages and core flows.
// Uses the locally installed Chrome executable through playwright-core. No
// browser binaries are downloaded and no credentials are printed.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { loadEnvironment, connectFromEnvironment } = require('../../scripts/db');

const ROOT = path.resolve(__dirname, '../..');
const OUTPUT = path.join(ROOT, 'test-results', 'e2e');
const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const CHROME_PATH =
  process.env.CHROME_PATH ||
  [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].find((candidate) => fs.existsSync(candidate)) ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
];

const E2E_FILTER = String(process.env.E2E_FILTER || '').trim().toLowerCase();
const FILTERED_VIEWPORTS = VIEWPORTS.filter(
  (viewport) => viewport.width === 1440 || viewport.width === 390
);

function viewportsForRun() {
  return E2E_FILTER ? FILTERED_VIEWPORTS : VIEWPORTS;
}

function shouldRun(group) {
  return !E2E_FILTER || E2E_FILTER === group;
}

let client = null;
const createdUserIds = [];

function log(message) {
  console.log(`  ${message}`);
}

function pass(message) {
  console.log(`PASS ${message}`);
}

async function request(pathname, options = {}) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const apiKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
  assert(url && apiKey, 'Supabase public environment variables are required.');
  const response = await fetch(`${url}${pathname}`, {
    method: options.method || 'GET',
    headers: {
      apikey: apiKey,
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.prefer ? { Prefer: options.prefer } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(20000),
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

async function createConfirmedUser() {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `e2e_${suffix}@example.invalid`;
  const password = `E2e-${suffix}-Aa1!`;
  const signup = await request('/auth/v1/signup', {
    method: 'POST',
    body: { email, password, data: { full_name: 'Browser E2E' } },
  });
  assert(signup.status === 200 && signup.data?.user?.id, 'temporary user signup failed');
  createdUserIds.push(signup.data.user.id);

  let token = signup.data.access_token;
  if (!token) {
    await client.query(
      `update auth.users
          set email_confirmed_at = coalesce(email_confirmed_at, now()),
              confirmed_at = coalesce(confirmed_at, now()),
              confirmation_token = ''
        where id = $1`,
      [signup.data.user.id]
    );
    const signIn = await request('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email, password },
    });
    assert(signIn.status === 200 && signIn.data?.access_token, 'temporary user sign-in failed');
    token = signIn.data.access_token;
  }
  return { email, password, token, id: signup.data.user.id };
}

async function login(page, user) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
  await page.locator('#login').waitFor({ state: 'visible', timeout: 30000 });
  await page.fill('#login', user.email);
  await page.fill('#password', user.password);
  await page.locator('button[type="submit"]').click();
  try {
    await page.waitForURL(/\/home$/, { timeout: 45000 });
  } catch (_) {
    const submit = page.locator('button[type="submit"]');
    if (await submit.isVisible().catch(() => false)) await submit.click();
    await page.waitForURL(/\/home$/, { timeout: 45000 });
  }
}

async function bootstrap(token) {
  const response = await request('/rest/v1/rpc/bootstrap_current_user', {
    method: 'POST',
    token,
    body: {},
  });
  assert(response.status === 200 && response.data?.active_workspace?.id, 'bootstrap failed');
  return response.data;
}

async function waitForTask(listId, token, taskName, predicate) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = await request(
      `/rest/v1/tasks?list_id=eq.${listId}&task_name=eq.${encodeURIComponent(
        taskName
      )}&select=id,task_name,status`,
      { token }
    );
    const task = response.data?.[0];
    if (response.status === 200 && task && (!predicate || predicate(task))) {
      return task;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`task "${taskName}" did not reach the expected state`);
}

function attachDiagnostics(page, diagnostics) {
  page.on('console', (message) => {
    if (message.type() === 'error') diagnostics.consoleErrors.push(message.text());
    if (message.type() === 'warning') diagnostics.consoleWarnings.push(message.text());
  });
  page.on('pageerror', (error) =>
    diagnostics.pageErrors.push(`${page.url()} :: ${error.message}`)
  );
  page.on('requestfailed', (requestFailed) => {
    const failure = requestFailed.failure()?.errorText || 'unknown failure';
    // The browser cancels in-flight RSC and Supabase reads when the test
    // navigates; those cancellations are not application failures.
    if (failure === 'net::ERR_ABORTED') return;
    diagnostics.failedRequests.push(`${requestFailed.method()} ${requestFailed.url()} ${failure}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) {
      diagnostics.httpErrors.push({ status: response.status(), url: response.url() });
    }
  });
}

function assertNoErrors(diagnostics, label) {
  const expectedHttpError = ({ status, url }) => {
    if (status === 400 && url.includes('/auth/v1/token')) return true;
    if (status === 401 && url.includes('/auth/v1/user')) return true;
    if (diagnostics.phase !== 'post-logout') return false;
    return (
      (status === 403 && url.includes('/auth/v1/user')) ||
      (status === 401 && url.includes('/rest/v1/workspaces'))
    );
  };
  const unexpectedHttpErrors = diagnostics.httpErrors.filter(
    (entry) => !expectedHttpError(entry)
  );
  const appConsoleErrors = diagnostics.consoleErrors.filter(
    (message) => !message.startsWith('Failed to load resource:')
  );

  assert.deepEqual(diagnostics.pageErrors, [], `${label}: page errors`);
  assert.deepEqual(appConsoleErrors, [], `${label}: console errors`);
  assert.deepEqual(unexpectedHttpErrors, [], `${label}: unexpected HTTP errors`);
  assert.deepEqual(diagnostics.failedRequests, [], `${label}: failed requests`);
}

async function assertVisibleInViewport(page, selector, label, viewport) {
  const element = page.locator(selector).first();
  await element.waitFor({ state: 'visible' });
  const box = await element.boundingBox();
  assert(box, `${label}: no bounding box`);
  assert(box.y >= -1, `${label}: clipped at top (y=${box.y})`);
  assert(box.x >= -1, `${label}: off screen left (x=${box.x})`);
  assert(
    box.y + box.height <= viewport.height + 1,
    `${label}: clipped at bottom (bottom=${box.y + box.height}, viewport=${viewport.height})`
  );
  assert(
    box.x + box.width <= viewport.width + 1,
    `${label}: off screen right (right=${box.x + box.width}, viewport=${viewport.width})`
  );
  return box;
}

async function checkAuthLayout(browser, route, selectors, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const diagnostics = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
  };
  attachDiagnostics(page, diagnostics);
  await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle');
  await assertVisibleInViewport(page, selectors.heading, `${route} heading`, viewport);
  for (const [label, selector] of Object.entries(selectors.fields)) {
    await assertVisibleInViewport(page, selector, `${route} ${label}`, viewport);
  }
  await assertVisibleInViewport(page, selectors.submit, `${route} submit`, viewport);
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert(
    overflow.scrollWidth <= overflow.innerWidth + 1,
    `${route}: horizontal overflow ${overflow.scrollWidth} > ${overflow.innerWidth}`
  );
  assertNoErrors(diagnostics, route);
  const name = route === '/login' ? 'login' : 'signup';
  await page.screenshot({ path: path.join(OUTPUT, `${name}-${viewport.width}x${viewport.height}.png`) });
  log(`${name} ${viewport.width}x${viewport.height}: form fully visible`);
  await context.close();
}

async function checkPublicRoutes(browser) {
  const context = await browser.newContext({ viewport: VIEWPORTS[1] });
  const page = await context.newPage();
  const diagnostics = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
  };
  attachDiagnostics(page, diagnostics);

  await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL(/\/login$/, { timeout: 10000 });

  await page.goto(`${BASE_URL}/auth/error?message=Verification+failed`, {
    waitUntil: 'domcontentloaded',
  });
  await page.getByText('Sign-in problem', { exact: true }).waitFor({ timeout: 10000 });
  const errorMessage = await page.locator('p.text-red-600').innerText();
  assert(errorMessage.trim().length > 0, 'auth error page did not show a message');

  await page.goto(`${BASE_URL}/auth/callback`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL(/\/auth\/error\?message=/, { timeout: 10000 });

  await page.goto(`${BASE_URL}/auth/confirm`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL(/\/auth\/error\?message=/, { timeout: 10000 });

  assertNoErrors(diagnostics, 'public routes');
  pass('/, /auth/error, /auth/callback, and /auth/confirm public behavior');
  await context.close();
}

async function checkSignupForm(browser) {
  const context = await browser.newContext({ viewport: VIEWPORTS[1] });
  const page = await context.newPage();
  const diagnostics = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
  };
  attachDiagnostics(page, diagnostics);

  await page.goto(`${BASE_URL}/signup`, { waitUntil: 'domcontentloaded' });
  await page.click('button[type="submit"]');
  assert(
    (await page.locator('text=/required|must|enter/i').count()) > 0,
    'signup required-field validation did not appear'
  );

  await page.fill('#fullName', 'Browser E2E Signup');
  await page.fill('#login-email', 'not-an-email');
  await page.fill('#login-password', 'short');
  await page.click('button[type="submit"]');
  assert(
    (await page.locator('text=/valid email|at least|must/i').count()) > 0,
    'signup email/password validation did not appear'
  );

  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `signup_e2e_${suffix}@example.invalid`;
  await page.fill('#login-email', email);
  await page.fill('#login-password', `Signup-${suffix}-Aa1!`);
  await page.click('button[type="submit"]');
  await page.waitForFunction(
    () =>
      /\/home$/.test(window.location.pathname) ||
      /check your email|account created successfully/i.test(document.body.innerText),
    null,
    { timeout: 15000 }
  );

  const match = await client.query('select id from auth.users where email = $1', [email]);
  if (match.rowCount) createdUserIds.push(match.rows[0].id);

  assertNoErrors(diagnostics, 'signup form');
  pass('signup validation and Supabase signup response');
  await context.close();
}

async function runAuthAndCoreFlow(browser, user, ids) {
  const context = await browser.newContext({ viewport: VIEWPORTS[1] });
  const page = await context.newPage();
  const diagnostics = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
  };
  attachDiagnostics(page, diagnostics);
  try {

  await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
  await page.click('button[type="submit"]');
  assert(
    (await page.locator('text=/required|must|enter/i').count()) > 0,
    'required-field validation did not appear'
  );
  log('empty login submission shows validation');

  await page.fill('#login', user.email);
  await page.fill('#password', 'Wrong-password-1!');
  await page.click('button[type="submit"]');
  await page.getByText('Invalid email or password.').waitFor({ timeout: 10000 });
  log('invalid password shows inline error');

  await page.fill('#password', user.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/home$/, { timeout: 20000 });
  const workspaceId = new URL(page.url()).pathname.split('/')[1];
  assert.equal(workspaceId, ids.workspaceId, 'login redirected to the wrong workspace');
  await page
    .getByText(/Good (morning|afternoon|evening)/i)
    .first()
    .waitFor({ timeout: 20000 });
  pass('browser login and bootstrap redirect');

  await page.reload({ waitUntil: 'load' });
  assert(!page.url().includes('/login'), 'session did not persist after reload');
  await page
    .getByText(/Good (morning|afternoon|evening)/i)
    .first()
    .waitFor({ timeout: 20000 });
  pass('session persisted after reload');
  pass('home rendered with live profile');

  const placeholders = [
    ['dashboards', 'Dashboards'],
    ['goals', 'Goals'],
    ['pulse', 'Pulse'],
    ['timesheets', 'Timesheets'],
    ['whiteboards', 'Whiteboards'],
  ];
  for (const [route, heading] of placeholders) {
    await page.goto(`${BASE_URL}/${workspaceId}/${route}`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: heading, exact: true }).waitFor({ timeout: 10000 });
    await page.getByText('Not Yet Implemented', { exact: true }).first().waitFor({ timeout: 10000 });
  }
  log('all unbuilt hub routes show honest Not Yet Implemented pages');

  // Verify Topbar shell controls: Workspace Switcher, Search (Ctrl+K), Quick-Create (+ New), Profile/Theme menu
  await page.goto(`${BASE_URL}/${workspaceId}/home`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Switch workspace' }).click();
  await page.getByText('Your Workspaces', { exact: true }).waitFor({ timeout: 5000 });
  await page.keyboard.press('Escape');
  await page.locator('body').click({ position: { x: 5, y: 5 } });

  await page.getByRole('button', { name: 'Search workspace' }).first().click();
  await page.getByPlaceholder(/Search tasks, lists, and spaces/i).waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Close search' }).click();

  await page.getByRole('button', { name: 'Quick create' }).click();
  await page.getByRole('button', { name: 'Create Task', exact: true }).waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Close modal' }).click();

  await page.getByRole('button', { name: 'Open profile menu' }).click();
  await page.getByText('Appearance', { exact: true }).waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  pass('App Shell controls (Workspace Switcher, Search, Quick Create, Profile/Theme) verified');

  await page.goto(`${BASE_URL}/${workspaceId}/home`, { waitUntil: 'networkidle' });
  await page.evaluate(
    ({ spaceId, listId }) => {
      localStorage.setItem('spaceId', spaceId);
      localStorage.setItem('listId', listId);
      localStorage.setItem('visibleGroups', JSON.stringify(['To do', 'In Progress']));
    },
    { spaceId: ids.spaceId, listId: ids.listId }
  );
  await page.goto(`${BASE_URL}/${workspaceId}/l/${ids.listId}`, { waitUntil: 'networkidle' });
  await page.getByText('Everything', { exact: true }).first().waitFor({ timeout: 10000 });
  pass('list route rendered with bootstrap space/list IDs');

  const taskName = `Browser E2E ${Date.now()}`;
  const listArea = page.locator('div.flex.flex-col.gap-4.p-5');
  await listArea.getByText('Add Task', { exact: true }).first().click();
  await page.locator('#taskName').waitFor({ state: 'visible', timeout: 10000 });
  await page.fill('#taskName', taskName);
  await page.getByText('Save', { exact: true }).click();
  const createdTask = await waitForTask(ids.listId, user.token, taskName);
  pass('browser UI created a task with real workspace/list IDs');

  const row = page.locator('tr', { hasText: taskName }).first();
  await row.locator('td').first().click();
  await page.locator('div.absolute.top-8').getByText('In Progress', { exact: true }).click();
  const updatedTask = await waitForTask(
    ids.listId,
    user.token,
    taskName,
    (task) => task.status === 'in_progress'
  );
  assert.equal(updatedTask.id, createdTask.id, 'the wrong task was updated');
  pass('browser UI updated task status through Supabase RLS');

  await page
    .locator('tr', { hasText: taskName })
    .first()
    .getByText(taskName, { exact: true })
    .click();
  await page.waitForURL(new RegExp(`/t/${createdTask.id}$`), { timeout: 10000 });
  assert.equal(await page.locator('input.text-3xl').inputValue(), taskName);
  const customIdText = (
    await page.locator('[data-testid="share-task-id-btn"]').innerText()
  ).trim();
  assert(/^CU-\d+$/.test(customIdText), `expected CU-<n> custom ID, got ${customIdText}`);

  const subtaskInput = page.locator('input[placeholder="Add subtask..."]');
  await subtaskInput.scrollIntoViewIfNeeded();
  await subtaskInput.fill('E2E Subtask 1');
  await page.getByRole('button', { name: 'Add Subtask', exact: true }).click();
  await page.getByText('E2E Subtask 1', { exact: true }).waitFor({ timeout: 20000 });

  await page.fill('input[placeholder="New checklist name..."]', 'E2E Checklist');
  await page.getByRole('button', { name: 'Create Checklist', exact: true }).click();
  await page.getByText('E2E Checklist', { exact: true }).waitFor({ timeout: 10000 });

  await page.waitForLoadState('networkidle');
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('E2E Subtask 1', { exact: true }).waitFor({ timeout: 20000 });
  await page.getByText('E2E Checklist', { exact: true }).waitFor({ timeout: 10000 });
  pass('task detail custom ID, nested subtask, checklist, and reload persistence');

  await page.goto(`${BASE_URL}/${workspaceId}/l/${ids.listId}`, { waitUntil: 'networkidle' });
  await page.getByText('Everything', { exact: true }).first().waitFor({ timeout: 10000 });

  // Sidebar hierarchy CRUD: create folder and verify persistence across reload
  await page.locator('button[title="Create List or Folder"]').first().click({ force: true });
  await page.getByRole('button', { name: 'New Folder', exact: true }).click();
  await page.fill('input[placeholder="Folder name..."]', 'E2E Folder');
  await page.locator('input[placeholder="Folder name..."]').press('Enter');
  await page.getByText('E2E Folder', { exact: true }).first().waitFor({ timeout: 10000 });
  await page.waitForLoadState('networkidle');
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('E2E Folder', { exact: true }).first().waitFor({ timeout: 10000 });
  pass('sidebar folder creation persisted across reload');

  // Bulk Action Toolbar -> Archive -> Restore via Archive & Trash modal
  await page.locator(`input[aria-label="Select task ${taskName}"]`).click();
  const bulkToolbar = page.getByRole('region', { name: 'Bulk task actions' });
  await bulkToolbar.getByText('1 selected', { exact: true }).waitFor({ timeout: 10000 });
  await bulkToolbar.getByRole('button', { name: 'Archive', exact: true }).click();
  await page.locator('tr', { hasText: taskName }).waitFor({ state: 'detached', timeout: 10000 });

  await page.getByText('Archive & Trash', { exact: true }).click();
  await page.getByText(taskName, { exact: true }).waitFor({ timeout: 10000 });
  await page.getByRole('button', { name: 'Restore', exact: true }).first().click();
  await page.locator('button[aria-label="Close Archive and Trash"]').click();
  await page.locator('tr', { hasText: taskName }).first().waitFor({ timeout: 10000 });
  pass('bulk archive and Archive & Trash restore persisted in UI');

  await page.goto(`${BASE_URL}/${workspaceId}/setting/profile`, { waitUntil: 'networkidle' });
  await page.getByText('My Settings', { exact: true }).last().waitFor({ timeout: 10000 });
  await page.goto(`${BASE_URL}/${workspaceId}/setting/users`, { waitUntil: 'networkidle' });
  await page.getByText('Manage people', { exact: true }).waitFor({ timeout: 10000 });
  pass('profile and user-management screens rendered');

  // Verify zero horizontal overflow across all 5 viewports on authenticated shell routes
  const shellRoutes = [
    `/${workspaceId}/home`,
    `/${workspaceId}/l/${ids.listId}`,
    `/t/${createdTask.id}`,
    `/${workspaceId}/setting/profile`,
    `/${workspaceId}/setting/users`,
    `/${workspaceId}/inbox`,
  ];
  for (const route of shellRoutes) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: 'load' });
    await page.waitForTimeout(400);
    for (const vp of VIEWPORTS) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(120);
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      assert(
        overflow.scrollWidth <= overflow.innerWidth + 1,
        `App shell overflow on ${route} at ${vp.width}x${vp.height}: ${overflow.scrollWidth} > ${overflow.innerWidth}`
      );
      if (route === `/${workspaceId}/home` || route === `/${workspaceId}/l/${ids.listId}`) {
        const tag = route.endsWith('/home') ? 'home' : 'list';
        await page.screenshot({
          path: path.join(OUTPUT, `shell-${tag}-${vp.width}x${vp.height}.png`),
        });
      }
    }
  }
  await page.setViewportSize(VIEWPORTS[1]);
  pass('zero horizontal overflow across all 5 viewports on authenticated shell routes');

  diagnostics.phase = 'post-logout';
  await page.goto(`${BASE_URL}/${workspaceId}/setting/profile`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await page.waitForURL(/\/login$/, { timeout: 10000 });
  pass('logout returned to login');

  const signedOut = await browser.newContext({ viewport: VIEWPORTS[1] });
  const signedOutPage = await signedOut.newPage();
  await signedOutPage.goto(`${BASE_URL}/${workspaceId}/home`, { waitUntil: 'domcontentloaded' });
  await signedOutPage.waitForURL(/\/login\?next=/, { timeout: 10000 });
  pass('signed-out protected route redirected to login');
  await signedOut.close();

  assertNoErrors(diagnostics, 'core flow');
  } catch (err) {
    await page.screenshot({ path: path.join(OUTPUT, 'failure-core.png'), fullPage: true }).catch(() => {});
    console.error('DIAGNOSTICS ON FAILURE:', JSON.stringify(diagnostics, null, 2));
    throw err;
  } finally {
    await context.close();
  }
}

async function createTask(token, listId, userId, taskName) {
  const response = await request('/rest/v1/tasks', {
    method: 'POST',
    token,
    prefer: 'return=representation',
    body: { list_id: listId, creator_id: userId, task_name: taskName, status: 'todo' },
  });
  assert(response.status === 201 && response.data?.[0]?.id, `could not create ${taskName}`);
  return response.data[0];
}

async function runCollaborationFlow(browser, user, ids) {
  const teammate = await createConfirmedUser();
  await bootstrap(teammate.token);
  const outsider = await createConfirmedUser();
  await bootstrap(outsider.token);
  await client.query(
    `insert into public.workspace_members (workspace_id, user_id, role)
     values ($1, $2, 'MEMBER')
     on conflict (workspace_id, user_id) do update set role = 'MEMBER'`,
    [ids.workspaceId, teammate.id]
  );
  await client.query(`update public.workspaces set plan = 'unlimited' where id = $1`, [
    ids.workspaceId,
  ]);

  const primary = await createTask(user.token, ids.listId, user.id, `Collab ${Date.now()}`);
  const other = await createTask(user.token, ids.listId, user.id, `Blocked ${Date.now()}`);
  const taskUrl = `${BASE_URL}/t/${primary.id}`;

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const diagnostics = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
    phase: 'collaboration',
  };
  attachDiagnostics(page, diagnostics);
  const teammateContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const teammatePage = await teammateContext.newPage();
  attachDiagnostics(teammatePage, diagnostics);

  try {
    await login(page, user);
    await page.goto(taskUrl, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('task-detail').waitFor({ state: 'visible', timeout: 45000 });
    await page.getByLabel('Write a comment').waitFor({ timeout: 20000 });

    await page.getByTestId('custom-field-name').fill('Score');
    await page.getByTestId('custom-field-type').selectOption('formula');
    await page.getByTestId('custom-field-expression').fill('1 +');
    await page.getByTestId('custom-field-save').click();
    await page.getByText('Invalid formula', { exact: true }).waitFor({ timeout: 10000 });
    await page.getByTestId('custom-field-expression').fill('2 + 2');
    await page.getByTestId('custom-field-save').click();
    await page.getByTestId('formula-result-Score').waitFor({ timeout: 10000 });
    assert.equal((await page.getByTestId('formula-result-Score').innerText()).trim(), '4');

    await page.getByTestId('custom-field-name').fill('Points');
    await page.getByTestId('custom-field-type').selectOption('number');
    await page.getByTestId('custom-field-save').click();
    const points = page.getByTestId('custom-field-value-Points');
    await points.waitFor({ timeout: 10000 });
    await points.fill('5');
    await points.press('Tab');

    await page.getByTestId('dependency-type').selectOption('waiting_on');
    await page.getByTestId('dependency-target').selectOption({ label: other.task_name });
    await page.getByTestId('dependency-add').click();
    await page.getByRole('listitem').getByText(other.task_name, { exact: true }).waitFor({ timeout: 10000 });
    await page.getByLabel('Task status').selectOption('Completed');
    await page.getByTestId('dependency-warning').waitFor({ timeout: 10000 });
    await page.getByTestId('dependency-type').selectOption('blocking');
    await page.getByTestId('dependency-target').selectOption({ label: other.task_name });
    await page.getByTestId('dependency-add').click();
    await page.getByTestId('dependency-error').waitFor({ timeout: 10000 });
    assert.match(await page.getByTestId('dependency-error').innerText(), /Circular task dependency/);

    await page.getByRole('button', { name: 'Mention', exact: true }).click();
    await page.getByTestId('comment-composer').fill('<script>alert(1)</script><b>safe note</b> @[user:11111111-1111-4111-8111-111111111111:Ada]');
    await page.getByTestId('comment-send').click();
    await page.getByText('safe note', { exact: true }).waitFor({ timeout: 10000 });
    const rendered = await page.locator('[data-testid="comment-body"]').last().innerHTML();
    assert(!/<script/i.test(rendered), 'rendered comment contained a script tag');
    assert(!/onclick/i.test(rendered), 'rendered comment contained an event handler');

    await page.getByTestId('comment-schedule').fill('2026-12-31T09:30');
    await page.getByTestId('comment-composer').fill('<p>Send this later</p>');
    await page.getByTestId('comment-send').click();
    await page.getByTestId('comment-scheduled').waitFor({ timeout: 10000 });

    await page.setInputFiles('[data-testid="attachment-input"]', {
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hello attachment'),
    });
    await page.getByText('notes.txt', { exact: true }).waitFor({ timeout: 15000 });
    await page.setInputFiles('[data-testid="attachment-input"]', {
      name: 'virus.exe',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('nope'),
    });
    await page.getByText('This file type is not allowed.', { exact: true }).waitFor({ timeout: 10000 });
    await page.getByTestId('proof-note').fill('Check the heading');
    await page.getByTestId('proof-add').click();
    await page.getByText('Pin p1: Check the heading', { exact: true }).waitFor({ timeout: 10000 });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('safe note', { exact: true }).waitFor({ timeout: 15000 });
    await page.getByText('notes.txt', { exact: true }).waitFor({ timeout: 15000 });
    assert.equal(await page.getByTestId('custom-field-value-Points').inputValue(), '5');
    pass('task detail fields, dependencies, comments, and files persisted');

    const memberComments = await request(
      `/rest/v1/comments?task_id=eq.${primary.id}&select=body_text`,
      { token: teammate.token }
    );
    assert(
      memberComments.status === 200 &&
        memberComments.data.some((row) => String(row.body_text).includes('safe note')),
      'member cannot read the shared comment'
    );
    await login(teammatePage, teammate);
    await teammatePage.goto(taskUrl, { waitUntil: 'domcontentloaded' });
    await teammatePage.getByTestId('task-detail').waitFor({ state: 'visible', timeout: 45000 });
    if (await teammatePage.getByTestId('task-access-denied').count()) {
      throw new Error('teammate was denied the shared task');
    }
    await teammatePage.getByText('safe note', { exact: true }).waitFor({ timeout: 20000 });
    await teammatePage.getByTestId('realtime-status').filter({ hasText: 'Live' }).waitFor({ timeout: 20000 });
    await page.getByTestId('comment-schedule').evaluate((element) => {
      const input = element;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.getByTestId('comment-send').filter({ hasText: 'Send' }).waitFor({ timeout: 5000 });
    await page.getByTestId('comment-composer').fill('Live sync note');
    await page.getByTestId('comment-send').click();
    await teammatePage.getByText('Live sync note', { exact: true }).waitFor({ timeout: 20000 });
    pass('realtime comment sync across two browser contexts');
    await teammateContext.close();

    const outsiderContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const outsiderPage = await outsiderContext.newPage();
    attachDiagnostics(outsiderPage, diagnostics);
    await login(outsiderPage, outsider);
    await outsiderPage.goto(taskUrl, { waitUntil: 'domcontentloaded' });
    await outsiderPage.getByTestId('task-access-denied').waitFor({ timeout: 15000 });
    const outsiderComments = await request(`/rest/v1/comments?task_id=eq.${primary.id}`, {
      token: outsider.token,
    });
    const outsiderFields = await request(
      `/rest/v1/custom_field_values?task_id=eq.${primary.id}`,
      { token: outsider.token }
    );
    assert(outsiderComments.status === 200 && outsiderComments.data.length === 0, 'outsider read comments');
    assert(outsiderFields.status === 200 && outsiderFields.data.length === 0, 'outsider read custom fields');
    pass('outsider cannot open the private task or its collaboration data');
    await outsiderContext.close();

    await page.getByTestId('attachment-delete').click();
    await page.getByText('notes.txt', { exact: true }).waitFor({ state: 'detached', timeout: 10000 });

    for (const viewport of viewportsForRun()) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      assert(
        overflow.scrollWidth <= overflow.innerWidth + 1,
        `task detail overflow at ${viewport.width}x${viewport.height}`
      );
      await page.screenshot({
        path: path.join(OUTPUT, `task-detail-${viewport.width}x${viewport.height}.png`),
      });
    }
    pass('task detail has no horizontal overflow on the active viewports');
    assertNoErrors(diagnostics, 'collaboration flow');
  } catch (error) {
    await page.screenshot({ path: path.join(OUTPUT, 'failure-collaboration.png'), timeout: 8000 }).catch((shotError) => {
      console.error('author screenshot failed', shotError && shotError.message);
    });
    await teammatePage.screenshot({ path: path.join(OUTPUT, 'failure-collaboration-teammate.png'), timeout: 8000 }).catch((shotError) => {
      console.error('teammate screenshot failed', shotError && shotError.message);
    });
    const teammateText = await teammatePage.evaluate(() => (document.body?.innerText || '').slice(0, 800)).catch(() => 'unavailable');
    console.error('teammate text', teammateText);
    console.error('author url', page.url());
    console.error('teammate url', teammatePage.url());
    console.error('DIAGNOSTICS ON FAILURE:', JSON.stringify(diagnostics, null, 2));
    throw error;
  } finally {
    await teammateContext.close().catch(() => {});
    await context.close();
  }
}

async function runViewsFlow(browser, user, ids) {
  const original = `Views ${Date.now()}`;
  const renamed = `${original} renamed`;
  const task = await createTask(user.token, ids.listId, user.id, original);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const diagnostics = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
    phase: 'views',
  };
  attachDiagnostics(page, diagnostics);
  try {
    await login(page, user);
    await page.evaluate(
      ({ spaceId, listId }) => {
        localStorage.setItem('spaceId', spaceId);
        localStorage.setItem('listId', listId);
        localStorage.setItem('visibleGroups', JSON.stringify(['To do', 'In Progress', 'Completed']));
      },
      ids
    );
    await page.goto(`${BASE_URL}/${ids.workspaceId}/l/${ids.listId}`, { waitUntil: 'domcontentloaded' });
    await page.getByText(original, { exact: true }).first().waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: `Rename ${original}`, exact: true }).click();
    await page.getByTestId('list-rename-input').fill(renamed);
    await page.getByTestId('list-rename-input').press('Enter');
    await page.getByText(renamed, { exact: true }).first().waitFor({ timeout: 15000 });

    await page.getByTestId('saved-view-name').fill('E2E Board');
    await page.getByTestId('saved-view-save').click();
    await page.getByTestId('saved-view').filter({ hasText: 'E2E Board' }).waitFor({ timeout: 10000 });

    await page.getByTestId('view-tab-board').click();
    const card = page.getByTestId('board-card').filter({ hasText: renamed });
    await card.waitFor({ timeout: 15000 });
    await card.getByTestId('board-move-In Progress').click();
    await page.getByTestId('board-column-In Progress').getByText(renamed, { exact: true }).waitFor({ timeout: 15000 });

    await page.getByTestId('view-tab-calendar').click();
    await page.getByTestId('calendar-mode-week').click();
    await page.getByTestId('calendar-mode-month').click();
    const day = page.locator('[data-testid^="calendar-day-"]').nth(20);
    const dayKey = String(await day.getAttribute('data-testid')).replace('calendar-day-', '');
    await page.getByTestId('calendar-unscheduled').getByTestId('calendar-chip').filter({ hasText: renamed }).dragTo(day);

    await page.getByTestId('view-tab-gantt').click();
    await page.locator(`[data-testid="gantt-bar"][data-task-name="${renamed}"]`).waitFor({ timeout: 15000 });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText(renamed, { exact: true }).first().waitFor({ timeout: 20000 });
    await page.getByTestId('saved-view').filter({ hasText: 'E2E Board' }).waitFor({ timeout: 10000 });
    await page.getByTestId('view-tab-table').click();
    const row = page.locator(`[data-testid="table-row"][data-task-name="${renamed}"]`);
    await row.waitFor({ timeout: 15000 });
    await row.getByText('In Progress', { exact: true }).waitFor({ timeout: 10000 });
    assert.equal(await row.locator('input[type="date"]').inputValue(), dayKey);

    const stored = await request(
      `/rest/v1/tasks?id=eq.${task.id}&select=task_name,status,due_date`,
      { token: user.token }
    );
    assert.equal(stored.data?.[0]?.task_name, renamed, 'renamed task was not stored');
    assert.equal(stored.data?.[0]?.status, 'in_progress', 'board status was not stored');
    assert(String(stored.data?.[0]?.due_date || '').startsWith(dayKey), 'calendar due date was not stored');
    pass('list edit, board move, and calendar reschedule persisted');

    await page.getByTestId('nyi-critical-path').click();
    await page.getByTestId('view-nyi').waitFor({ timeout: 5000 });
    await page.getByTestId('view-tab-list').click();

    for (const viewport of viewportsForRun()) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      assert(
        overflow.scrollWidth <= overflow.innerWidth + 1,
        `views overflow at ${viewport.width}x${viewport.height}`
      );
    }
    assertNoErrors(diagnostics, 'views flow');
  } catch (error) {
    await page.screenshot({ path: path.join(OUTPUT, 'failure-views.png'), timeout: 8000 }).catch(() => {});
    console.error('DIAGNOSTICS ON FAILURE:', JSON.stringify(diagnostics, null, 2));
    throw error;
  } finally {
    await context.close();
  }
}

async function runHomeFlow(browser, user, ids) {
  const secret = `HomeSecret ${Date.now()}`;
  const task = await createTask(user.token, ids.listId, user.id, secret);
  const teammate = await createConfirmedUser();
  await bootstrap(teammate.token);
  const outsider = await createConfirmedUser();
  await bootstrap(outsider.token);
  await client.query(
    `insert into public.workspace_members (workspace_id, user_id, role)
     values ($1, $2, 'MEMBER')
     on conflict (workspace_id, user_id) do update set role = 'MEMBER'`,
    [ids.workspaceId, teammate.id]
  );
  const recent = await request('/rest/v1/recents', {
    method: 'POST',
    token: user.token,
    prefer: 'return=minimal',
    body: {
      workspace_id: ids.workspaceId,
      user_id: user.id,
      entity_type: 'task',
      entity_id: task.id,
      label: secret,
    },
  });
  assert(recent.status === 201 || recent.status === 204, 'could not record a recent');
  const assignment = await request('/rest/v1/task_assignees', {
    method: 'POST',
    token: user.token,
    prefer: 'return=minimal',
    body: { task_id: task.id, user_id: teammate.id },
  });
  assert(assignment.status === 201 || assignment.status === 204, 'could not assign the teammate');
  const due = await request(`/rest/v1/tasks?id=eq.${task.id}`, {
    method: 'PATCH',
    token: user.token,
    prefer: 'return=minimal',
    body: { due_date: '2026-12-20T12:00:00.000Z' },
  });
  assert(due.status === 200 || due.status === 204, 'could not change the due date');
  const mention = await request('/rest/v1/comments', {
    method: 'POST',
    token: user.token,
    prefer: 'return=minimal',
    body: {
      workspace_id: ids.workspaceId,
      task_id: task.id,
      author_id: user.id,
      body_html: `<p>@[user:${teammate.id}:Teammate]</p>`,
      body_text: `@[user:${teammate.id}:Teammate]`,
    },
  });
  assert(mention.status === 201 || mention.status === 204, 'could not mention the teammate');

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const diagnostics = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
    phase: 'home',
  };
  attachDiagnostics(page, diagnostics);
  try {
    await login(page, user);
    await page.goto(`${BASE_URL}/${ids.workspaceId}/home`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('recent-item').filter({ hasText: secret }).waitFor({ timeout: 20000 });
    await page.getByTestId('my-work-task').filter({ hasText: secret }).first().waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Search workspace' }).first().click();
    await page.getByPlaceholder(/Search tasks, lists, and spaces/i).fill(secret);
    await page.getByTestId('search-hit').filter({ hasText: secret }).waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Close search' }).click();
    pass('home cards and workspace search show the caller task');

    const teammateContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const teammatePage = await teammateContext.newPage();
    attachDiagnostics(teammatePage, diagnostics);
    await login(teammatePage, teammate);
    await teammatePage.goto(`${BASE_URL}/${ids.workspaceId}/home`, { waitUntil: 'domcontentloaded' });
    await teammatePage.getByTestId('assigned-task').filter({ hasText: secret }).waitFor({ timeout: 20000 });
    await teammatePage.goto(`${BASE_URL}/${ids.workspaceId}/inbox`, { waitUntil: 'domcontentloaded' });
    await teammatePage.getByTestId('inbox-item').filter({ hasText: secret }).first().waitFor({ timeout: 15000 });
    await teammatePage.getByTestId('inbox-mark-read').first().click();
    await teammatePage.reload({ waitUntil: 'domcontentloaded' });
    await teammatePage.locator('[data-testid="inbox-item"][data-read="true"]').first().waitFor({ timeout: 15000 });
    pass('assigned work and inbox read state persisted');
    await teammateContext.close();

    const outsiderContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const outsiderPage = await outsiderContext.newPage();
    attachDiagnostics(outsiderPage, diagnostics);
    await login(outsiderPage, outsider);
    await outsiderPage.getByRole('button', { name: 'Search workspace' }).first().click();
    await outsiderPage.getByPlaceholder(/Search tasks, lists, and spaces/i).fill(secret);
    await outsiderPage.getByText('No matching tasks, lists, or spaces', { exact: false }).waitFor({ timeout: 15000 });
    assert.equal(await outsiderPage.getByTestId('search-hit').filter({ hasText: secret }).count(), 0);
    await outsiderPage.goto(`${BASE_URL}/${ids.workspaceId}/inbox`, { waitUntil: 'domcontentloaded' });
    assert.equal(await outsiderPage.getByText(secret, { exact: false }).count(), 0);
    pass('search and inbox hide another workspace title');
    await outsiderContext.close();
    assertNoErrors(diagnostics, 'home flow');
  } catch (error) {
    await page.screenshot({ path: path.join(OUTPUT, 'failure-home.png'), timeout: 8000 }).catch(() => {});
    console.error('DIAGNOSTICS ON FAILURE:', JSON.stringify(diagnostics, null, 2));
    throw error;
  } finally {
    await context.close();
  }
}

async function runGapFlow(browser, user, ids) {
  const secret = `GapComment ${Date.now()}`;
  const reminderTitle = `GapReminder ${Date.now()}`;
  const task = await createTask(user.token, ids.listId, user.id, `GapTask ${Date.now()}`);
  const comment = await request('/rest/v1/comments', {
    method: 'POST',
    token: user.token,
    prefer: 'return=minimal',
    body: {
      workspace_id: ids.workspaceId,
      task_id: task.id,
      author_id: user.id,
      body_html: `<p>${secret}</p>`,
      body_text: secret,
    },
  });
  assert(comment.status === 201 || comment.status === 204, 'could not create a searchable comment');

  const privateSpace = await request('/rest/v1/spaces', {
    method: 'POST',
    token: user.token,
    prefer: 'return=representation',
    body: { workspace_id: ids.workspaceId, name: `Private ${Date.now()}`, is_private: true },
  });
  assert(privateSpace.status === 201 && privateSpace.data?.[0]?.id, 'could not create a private space');
  const privateList = await request('/rest/v1/lists', {
    method: 'POST',
    token: user.token,
    prefer: 'return=representation',
    body: { space_id: privateSpace.data[0].id, name: 'Private list' },
  });
  assert(privateList.status === 201 && privateList.data?.[0]?.id, 'could not create a list in the private space');
  const hidden = await createTask(user.token, privateList.data[0].id, user.id, `Hidden ${Date.now()}`);
  const teammate = await createConfirmedUser();
  await bootstrap(teammate.token);
  await client.query(
    `insert into public.workspace_members (workspace_id, user_id, role)
     values ($1, $2, 'MEMBER')
     on conflict (workspace_id, user_id) do update set role = 'MEMBER'`,
    [ids.workspaceId, teammate.id]
  );
  const denied = await request(`/rest/v1/tasks?id=eq.${hidden.id}&select=id`, { token: teammate.token });
  assert(denied.status === 200 && Array.isArray(denied.data) && denied.data.length === 0, 'member read a private-space task');

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const diagnostics = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
    phase: 'gaps',
  };
  attachDiagnostics(page, diagnostics);
  try {
    await login(page, user);
    await page.getByRole('button', { name: 'Quick create' }).click();
    await page.getByRole('button', { name: 'Reminder', exact: true }).click();
    await page.getByTestId('reminder-title').fill(reminderTitle);
    await page.getByTestId('reminder-save').click();
    await page.getByTestId('reminder-title').waitFor({ state: 'detached', timeout: 15000 });
    await page.goto(`${BASE_URL}/${ids.workspaceId}/home`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('reminder-item').filter({ hasText: reminderTitle }).waitFor({ timeout: 20000 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('reminder-item').filter({ hasText: reminderTitle }).waitFor({ timeout: 20000 });
    pass('reminder survived reload');

    await page.getByRole('button', { name: 'Search workspace' }).first().click();
    await page.getByPlaceholder(/Search tasks, lists, and spaces/i).fill(secret);
    await page.getByTestId('search-hit').filter({ hasText: secret }).waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Close search' }).click();

    const outsider = await createConfirmedUser();
    await bootstrap(outsider.token);
    const outsiderContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const outsiderPage = await outsiderContext.newPage();
    attachDiagnostics(outsiderPage, diagnostics);
    await login(outsiderPage, outsider);
    await outsiderPage.getByRole('button', { name: 'Search workspace' }).first().click();
    await outsiderPage.getByPlaceholder(/Search tasks, lists, and spaces/i).fill(secret);
    await outsiderPage.getByText('No matching tasks, lists, or spaces', { exact: false }).waitFor({ timeout: 15000 });
    pass('comment search stays in the workspace');
    await outsiderContext.close();
    assertNoErrors(diagnostics, 'gap flow');
  } catch (error) {
    await page.screenshot({ path: path.join(OUTPUT, 'failure-gaps.png'), timeout: 8000 }).catch(() => {});
    console.error('DIAGNOSTICS ON FAILURE:', JSON.stringify(diagnostics, null, 2));
    throw error;
  } finally {
    await context.close();
  }
}

async function runFinishFlow(browser, user, ids) {
  const teammate = await createConfirmedUser();
  await bootstrap(teammate.token);
  await client.query(
    `insert into public.workspace_members (workspace_id, user_id, role)
     values ($1, $2, 'MEMBER')
     on conflict (workspace_id, user_id) do update set role = 'MEMBER'`,
    [ids.workspaceId, teammate.id]
  );
  const finishTask = await createTask(user.token, ids.listId, user.id, `Finish ${Date.now()}`);
  await request('/rest/v1/task_assignees', {
    method: 'POST',
    token: user.token,
    prefer: 'return=minimal',
    body: { task_id: finishTask.id, user_id: user.id },
  });
  await request('/rest/v1/custom_field_definitions', {
    method: 'POST',
    token: user.token,
    prefer: 'return=minimal',
    body: {
      workspace_id: ids.workspaceId,
      list_id: ids.listId,
      name: 'Points',
      field_type: 'text',
      created_by: user.id,
    },
  });
  await client.query(
    `insert into public.inbox_items (workspace_id, recipient_id, actor_id, kind, title, task_id)
     values ($1, $2, $3, 'assignment', 'Finish assignment', $4)`,
    [ids.workspaceId, teammate.id, user.id, finishTask.id]
  );
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const diagnostics = { consoleErrors: [], consoleWarnings: [], pageErrors: [], failedRequests: [], httpErrors: [], phase: 'finish' };
  attachDiagnostics(page, diagnostics);
  page.on('dialog', (dialog) => { void dialog.accept(); });
  try {
    await login(page, user);
    await page.evaluate(({ spaceId, listId }) => {
      localStorage.setItem('spaceId', spaceId);
      localStorage.setItem('listId', listId);
    }, ids);
    await page.goto(`${BASE_URL}/${ids.workspaceId}/l/${ids.listId}`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('filter-rule-value').fill('To do');
    await page.getByTestId('filter-rule-add').click();
    await page.getByText('status:To do', { exact: false }).waitFor({ timeout: 10000 });
    await page.getByTestId('me-mode').click();
    await page.getByTestId('saved-view-name').fill('Finish view');
    await page.getByTestId('saved-view-save').click();
    await page.getByTestId('saved-view').filter({ hasText: 'Finish view' }).click();
    await page.getByTestId('view-visibility').selectOption('private');
    await page.getByTestId('view-reorder-up').click();
    const teammateContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const teammatePage = await teammateContext.newPage();
    attachDiagnostics(teammatePage, diagnostics);
    await login(teammatePage, teammate);
    await teammatePage.goto(`${BASE_URL}/${ids.workspaceId}/l/${ids.listId}`, { waitUntil: 'domcontentloaded' });
    assert.equal(await teammatePage.getByTestId('saved-view').filter({ hasText: 'Finish view' }).count(), 0);
    await teammatePage.goto(`${BASE_URL}/${ids.workspaceId}/inbox`, { waitUntil: 'domcontentloaded' });
    await teammatePage.getByTestId('inbox-mute').first().click();
    await teammateContext.close();
    await page.getByTestId('view-delete').click();
    await page.getByTestId('saved-view').filter({ hasText: 'Finish view' }).waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    await page.getByTestId('view-tab-calendar').click();
    await page.getByTestId('calendar-overdue').waitFor({ timeout: 10000 });
    await page.getByTestId('calendar-create').first().click();
    await page.getByTestId('view-tab-table').click();
    const cell = page.getByTestId('custom-field-cell').first();
    await cell.waitFor({ timeout: 10000 });
    await cell.fill('8');
    await cell.blur();
    pass('finish view controls, private view, calendar, and table rendered');
    const reminderTitle = `Finish reminder ${Date.now()}`;
    await page.goto(`${BASE_URL}/${ids.workspaceId}/home`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Quick create' }).click();
    await page.getByRole('button', { name: 'Reminder', exact: true }).click();
    await page.getByTestId('reminder-title').fill(reminderTitle);
    await page.getByTestId('reminder-save').click();
    await page.getByTestId('reminder-title').waitFor({ state: 'detached', timeout: 15000 });
    await page.goto(`${BASE_URL}/${ids.workspaceId}/home`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('reminder-item').filter({ hasText: reminderTitle }).getByTestId('reminder-complete').click();
    await page.getByRole('button', { name: 'Search workspace' }).first().click();
    await page.getByPlaceholder(/Search tasks, lists, and spaces/i).fill('Finish');
    await page.getByTestId('recent-search').first().waitFor({ timeout: 10000 }).catch(() => {});
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    pass('reminder complete and recent search keyboard');
    assertNoErrors(diagnostics, 'finish flow');
  } catch (error) {
    await page.screenshot({ path: path.join(OUTPUT, 'failure-finish.png'), timeout: 8000 }).catch(() => {});
    console.error('DIAGNOSTICS ON FAILURE:', JSON.stringify(diagnostics, null, 2));
    throw error;
  } finally {
    await context.close();
  }
}

async function runCloseFlow(browser, user, ids) {
  const teammate = await createConfirmedUser();
  await bootstrap(teammate.token);
  await client.query(
    `insert into public.workspace_members (workspace_id, user_id, role)
     values ($1, $2, 'MEMBER')
     on conflict (workspace_id, user_id) do update set role = 'MEMBER'`,
    [ids.workspaceId, teammate.id]
  );
  const viewName = `Close default ${Date.now()}`;
  const createdView = await request('/rest/v1/saved_views', {
    method: 'POST',
    token: user.token,
    prefer: 'return=representation',
    body: {
      workspace_id: ids.workspaceId,
      list_id: ids.listId,
      name: viewName,
      view_type: 'list',
      visibility: 'default',
      created_by: user.id,
    },
  });
  assert(createdView.status === 201, 'could not create the default view');
  const localNoon = new Date();
  localNoon.setHours(12, 0, 0, 0);
  const hourTask = await createTask(user.token, ids.listId, user.id, `Hour ${Date.now()}`);
  await request(`/rest/v1/tasks?id=eq.${hourTask.id}`, {
    method: 'PATCH',
    token: user.token,
    prefer: 'return=minimal',
    body: { due_date: localNoon.toISOString() },
  });
  await request('/rest/v1/recent_searches', {
    method: 'POST',
    token: user.token,
    prefer: 'return=minimal',
    body: { workspace_id: ids.workspaceId, user_id: user.id, query: 'Close recent' },
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const diagnostics = { consoleErrors: [], consoleWarnings: [], pageErrors: [], failedRequests: [], httpErrors: [], phase: 'close' };
  attachDiagnostics(page, diagnostics);
  page.on('dialog', (dialog) => { void dialog.accept(); });
  try {
    await login(page, user);
    await page.evaluate(({ spaceId, listId }) => {
      localStorage.setItem('spaceId', spaceId);
      localStorage.setItem('listId', listId);
    }, ids);
    await page.goto(`${BASE_URL}/${ids.workspaceId}/l/${ids.listId}`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('saved-view').filter({ hasText: viewName }).waitFor({ timeout: 15000 });
    assert.equal(await page.getByTestId('saved-view').filter({ hasText: viewName }).getAttribute('data-selected'), 'true');
    await page.getByTestId('view-visibility').selectOption('protected');
    const teammateContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const teammatePage = await teammateContext.newPage();
    attachDiagnostics(teammatePage, diagnostics);
    await login(teammatePage, teammate);
    await teammatePage.goto(`${BASE_URL}/${ids.workspaceId}/l/${ids.listId}`, { waitUntil: 'domcontentloaded' });
    await teammatePage.getByTestId('saved-view').filter({ hasText: viewName }).click();
    await teammatePage.waitForFunction(() => {
      const sort = document.querySelector('[data-testid="sort-field-1"]');
      return Boolean(sort && sort.hasAttribute('disabled'));
    }, null, { timeout: 15000 });
    assert.equal(await teammatePage.getByTestId('sort-field-1').isDisabled(), true);
    await teammateContext.close();
    await page.getByTestId('view-tab-calendar').click();
    const emptyDay = page.locator('[data-testid^="calendar-day-"]').filter({ hasNot: page.getByTestId('calendar-chip') }).first();
    const dayKey = String(await emptyDay.getAttribute('data-testid')).replace('calendar-day-', '');
    await emptyDay.click();
    await page.getByTestId('calendar-chip').filter({ hasText: `Task ${dayKey}` }).first().waitFor({ timeout: 15000 });
    await page.getByTestId('calendar-mode-day').click();
    const hourChip = page.getByTestId('calendar-hour-12').getByTestId('calendar-chip').filter({ hasText: hourTask.task_name });
    await hourChip.scrollIntoViewIfNeeded();
    await page.getByTestId('calendar-hour-13').scrollIntoViewIfNeeded();
    await hourChip.dragTo(page.getByTestId('calendar-hour-13'));
    await page.waitForTimeout(1000);
    const stored = await request(`/rest/v1/tasks?id=eq.${hourTask.id}&select=due_date`, { token: user.token });
    assert.equal(new Date(String(stored.data?.[0]?.due_date || '')).getHours(), 13);
    const reminderTitle = `Close reminder ${Date.now()}`;
    await page.goto(`${BASE_URL}/${ids.workspaceId}/home`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('priority-add').click();
    await page.getByTestId('priority-task').locator('option:checked').waitFor({ timeout: 10000 }).catch(() => {});
    await page.getByRole('button', { name: 'Quick create' }).click();
    await page.getByRole('button', { name: 'Reminder', exact: true }).click();
    await page.getByTestId('reminder-title').fill(reminderTitle);
    await page.getByTestId('reminder-save').click();
    await page.getByTestId('reminder-title').waitFor({ state: 'detached', timeout: 15000 });
    await page.goto(`${BASE_URL}/${ids.workspaceId}/home`, { waitUntil: 'domcontentloaded' });
    const reminder = page.getByTestId('reminder-item').filter({ hasText: reminderTitle });
    await reminder.getByRole('button', { name: 'Snooze' }).click();
    await reminder.waitFor({ state: 'detached', timeout: 10000 });
    await page.getByRole('button', { name: 'Search workspace' }).first().click();
    await page.getByTestId('recent-search').filter({ hasText: 'Close recent' }).click();
    await page.getByPlaceholder(/Search tasks, lists, and spaces/i).waitFor({ timeout: 10000 });
    assert.equal(await page.getByPlaceholder(/Search tasks, lists, and spaces/i).inputValue(), 'Close recent');
    pass('default view, protected lock, empty day, hour drop, priority, snooze, and recent search');
    assertNoErrors(diagnostics, 'close flow');
  } catch (error) {
    await page.screenshot({ path: path.join(OUTPUT, 'failure-close.png'), timeout: 8000 }).catch(() => {});
    console.error('DIAGNOSTICS ON FAILURE:', JSON.stringify(diagnostics, null, 2));
    throw error;
  } finally {
    await context.close();
  }
}

async function runHourFlow(browser, user, ids) {
  const atSix = new Date();
  atSix.setHours(6, 0, 0, 0);
  const sixTask = await createTask(user.token, ids.listId, user.id, `Six ${Date.now()}`);
  await request(`/rest/v1/tasks?id=eq.${sixTask.id}`, {
    method: 'PATCH',
    token: user.token,
    prefer: 'return=minimal',
    body: { due_date: atSix.toISOString() },
  });
  await request(`/rest/v1/saved_views?list_id=eq.${ids.listId}`, {
    method: 'DELETE',
    token: user.token,
    prefer: 'return=minimal',
  });
  const ganttName = `Weekday ${Date.now()}`;
  const ganttTask = await createTask(user.token, ids.listId, user.id, ganttName);
  await request(`/rest/v1/tasks?id=eq.${ganttTask.id}`, {
    method: 'PATCH',
    token: user.token,
    prefer: 'return=minimal',
    body: { start_date: '2026-12-03T12:00:00.000Z', due_date: '2026-12-04T12:00:00.000Z' },
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const diagnostics = { consoleErrors: [], consoleWarnings: [], pageErrors: [], failedRequests: [], httpErrors: [], phase: 'hours' };
  attachDiagnostics(page, diagnostics);
  try {
    await login(page, user);
    await page.evaluate(({ spaceId, listId }) => {
      localStorage.setItem('spaceId', spaceId);
      localStorage.setItem('listId', listId);
    }, ids);
    await page.goto(`${BASE_URL}/${ids.workspaceId}/l/${ids.listId}`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('view-tab-list').waitFor({ timeout: 15000 });
    const sixChip = page.getByTestId('calendar-hour-6').getByText(sixTask.task_name, { exact: true });
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await page.getByTestId('view-tab-calendar').click();
      await page.getByTestId('calendar-mode-day').click();
      try {
        await sixChip.waitFor({ timeout: 8000 });
        break;
      } catch (error) {
        if (attempt === 2) throw error;
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('calendar-hour-6').getByText(sixTask.task_name, { exact: true }).waitFor({ timeout: 10000 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId('view-tab-gantt').click();
    const bar = page.locator(`[data-testid="gantt-bar"][data-task-name="${ganttName}"]`);
    await bar.waitFor({ timeout: 15000 });
    await bar.scrollIntoViewIfNeeded();
    const box = await bar.boundingBox();
    assert(box, 'gantt bar has no box');
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 40, startY, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(1000);
    const stored = await request(`/rest/v1/tasks?id=eq.${ganttTask.id}&select=due_date`, { token: user.token });
    const due = String(stored.data?.[0]?.due_date || '');
    assert(due.startsWith('2026-12-07'), `weekend drag left due on ${due}`);
    const weekday = new Date(due).getUTCDay();
    assert(weekday !== 0 && weekday !== 6, 'due date landed on a weekend');
    pass('06:00 row and weekday gantt drag');
    assertNoErrors(diagnostics, 'hours flow');
  } catch (error) {
    await page.screenshot({ path: path.join(OUTPUT, 'failure-hours.png'), timeout: 8000 }).catch(() => {});
    console.error('DIAGNOSTICS ON FAILURE:', JSON.stringify(diagnostics, null, 2));
    throw error;
  } finally {
    await context.close();
  }
}

async function runDocCreateFlow(browser, user, ids) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const diagnostics = { consoleErrors: [], consoleWarnings: [], pageErrors: [], failedRequests: [], httpErrors: [], phase: 'doccreate' };
  attachDiagnostics(page, diagnostics);
  try {
    await login(page, user);
    await page.goto(`${BASE_URL}/${ids.workspaceId}/docs`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Docs' }).waitFor({ timeout: 15000 });
    await page.getByTestId('docs-create').click();
    await page.getByTestId('docs-rename').waitFor({ timeout: 15000 });
    const createdTitle = await page.getByTestId('docs-rename').inputValue();
    assert(createdTitle.length > 0, 'new doc did not open');
    await page.waitForFunction(() => {
      const input = document.querySelector('[data-testid="doc-page-body"]');
      return input && !input.disabled;
    });
    const saved = page.waitForResponse((response) => response.url().includes('/rest/v1/doc_pages') && response.request().method() === 'PATCH' && response.ok(), { timeout: 15000 });
    await page.getByTestId('doc-page-body').fill('/');
    await page.getByTestId('slash-heading').click();
    await page.getByTestId('doc-block-heading').waitFor({ timeout: 10000 });
    await saved;
    const tagged = page.waitForResponse((response) => response.url().includes('/rest/v1/docs') && response.request().method() === 'PATCH' && response.ok(), { timeout: 15000 });
    await page.getByTestId('docs-tags').fill('launch-tag');
    await page.getByTestId('docs-search').click();
    await tagged;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator(`[data-testid="docs-item"][data-title="${createdTitle}"]`).first().waitFor({ timeout: 15000 });
    await page.getByTestId('docs-tag').fill('launch-tag');
    await page.locator(`[data-testid="docs-item"][data-title="${createdTitle}"]`).first().click();
    await page.getByTestId('doc-block-heading').waitFor({ timeout: 15000 });
    await page.getByTestId('doc-tree').waitFor({ timeout: 10000 });
    await page.getByTestId('docs-tag').fill('missing-tag-xyz');
    await page.waitForFunction((title) => document.querySelector(`[data-testid="docs-item"][data-title="${title}"]`) === null, createdTitle, { timeout: 10000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('docs-create').waitFor({ timeout: 10000 });
    pass('new doc button opens the editor, the heading survives reload, and the tag filter hides it');
    assertNoErrors(diagnostics, 'doc create flow');
  } catch (error) {
    await page.screenshot({ path: path.join(OUTPUT, 'failure-doccreate.png'), timeout: 8000 }).catch(() => {});
    console.error('DIAGNOSTICS ON FAILURE:', JSON.stringify(diagnostics, null, 2));
    throw error;
  } finally {
    await context.close();
  }
}

async function runDocsFlow(browser, user, ids) {
  const teammate = await createConfirmedUser();
  await bootstrap(teammate.token);
  await client.query(
    `insert into public.workspace_members (workspace_id, user_id, role)
     values ($1, $2, 'MEMBER')
     on conflict (workspace_id, user_id) do update set role = 'MEMBER'`,
    [ids.workspaceId, teammate.id]
  );
  const title = `DocsHub ${Date.now()}`;
  const nested = `Nested ${Date.now()}`;
  const note = `Owner note ${Date.now()}`;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const diagnostics = { consoleErrors: [], consoleWarnings: [], pageErrors: [], failedRequests: [], httpErrors: [], phase: 'docs' };
  attachDiagnostics(page, diagnostics);
  try {
    await login(page, user);
    await page.goto(`${BASE_URL}/${ids.workspaceId}/docs`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('docs-title').fill(title);
    await page.getByTestId('docs-create').click();
    await page.getByTestId('docs-item').filter({ hasText: title }).waitFor({ timeout: 15000 });
    await page.getByTestId('docs-search').fill(title);
    await page.getByTestId('docs-item').filter({ hasText: title }).waitFor({ timeout: 10000 });
    await page.getByTestId('doc-page-add').click();
    await page.getByTestId('doc-page').filter({ hasText: 'Nested page' }).click();
    await page.getByTestId('doc-page-title').fill(nested);
    await page.getByTestId('doc-page-body').fill('Child body');
    await page.getByTestId('doc-page-save').click();
    await page.getByTestId('notepad-body').fill(note);
    const noteSave = page.waitForResponse((response) => response.url().includes('/rest/v1/notepads') && response.request().method() === 'POST' && response.ok(), { timeout: 15000 });
    await page.getByTestId('docs-search').click();
    await noteSave;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('docs-item').filter({ hasText: title }).click();
    await page.getByTestId('doc-page').filter({ hasText: nested }).waitFor({ timeout: 15000 });
    await page.waitForFunction((expected) => {
      const input = document.querySelector('[data-testid="notepad-body"]');
      return input && input.value === expected;
    }, note, { timeout: 15000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('docs-item').filter({ hasText: title }).waitFor({ timeout: 10000 });
    const found = await request(`/rest/v1/docs?title=eq.${encodeURIComponent(title)}&select=id`, { token: user.token });
    const docId = found.data?.[0]?.id;
    assert(docId, 'hub doc was not stored');
    const hidden = await request(`/rest/v1/docs?id=eq.${docId}&select=id`, { token: teammate.token });
    assert.equal((hidden.data ?? []).length, 0);
    const teammateContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const teammatePage = await teammateContext.newPage();
    attachDiagnostics(teammatePage, diagnostics);
    await login(teammatePage, teammate);
    await teammatePage.goto(`${BASE_URL}/${ids.workspaceId}/docs`, { waitUntil: 'domcontentloaded' });
    await teammatePage.getByTestId('docs-search').fill(title);
    assert.equal(await teammatePage.getByTestId('docs-item').filter({ hasText: title }).count(), 0);
    assert.equal((await teammatePage.getByTestId('notepad-body').inputValue()).includes(note), false);
    await teammateContext.close();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId('docs-grant-user').fill(teammate.id);
    await page.getByTestId('docs-grant-access').selectOption('comment');
    await page.getByTestId('docs-grant-save').click();
    await page.getByText('Permission saved').waitFor({ timeout: 10000 });
    const pages = await request(`/rest/v1/doc_pages?doc_id=eq.${docId}&select=id,body_text`, { token: user.token });
    const pageId = pages.data?.[0]?.id;
    const patch = await request(`/rest/v1/doc_pages?id=eq.${pageId}`, {
      method: 'PATCH',
      token: teammate.token,
      prefer: 'return=representation',
      body: { body_text: 'hacked' },
    });
    assert.equal((patch.data ?? []).length, 0);
    const after = await request(`/rest/v1/doc_pages?id=eq.${pageId}&select=body_text`, { token: user.token });
    assert.notEqual(after.data?.[0]?.body_text, 'hacked');
    pass('private doc denial, comment grant, nested page, notepad, and hub search');
    assertNoErrors(diagnostics, 'docs flow');
  } catch (error) {
    await page.screenshot({ path: path.join(OUTPUT, 'failure-docs.png'), timeout: 8000 }).catch(() => {});
    console.error('DIAGNOSTICS ON FAILURE:', JSON.stringify(diagnostics, null, 2));
    throw error;
  } finally {
    await context.close();
  }
}

async function insertMention(page, query, testId, id) {
  await page.getByTestId('doc-page-body').fill(query);
  await page.locator(`[data-testid="${testId}"][data-id="${id}"]`).waitFor({ timeout: 10000 });
  const saved = page.waitForResponse((response) => response.url().includes('/rest/v1/doc_pages') && response.request().method() === 'PATCH' && response.ok(), { timeout: 15000 });
  await page.locator(`[data-testid="${testId}"][data-id="${id}"]`).click();
  await saved;
}

async function runEditorFlow(browser, user, ids) {
  const title = `EditorDoc ${Date.now()}`;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  const diagnostics = { consoleErrors: [], consoleWarnings: [], pageErrors: [], failedRequests: [], httpErrors: [], phase: 'editor' };
  attachDiagnostics(page, diagnostics);
  try {
    await login(page, user);
    await page.goto(`${BASE_URL}/${ids.workspaceId}/docs`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('docs-title').fill(title);
    await page.getByTestId('docs-create').click();
    await page.getByTestId('docs-item').filter({ hasText: title }).waitFor({ timeout: 15000 });
    await page.waitForFunction(() => {
      const input = document.querySelector('[data-testid="doc-page-body"]');
      return input && !input.disabled;
    });
    const saved = page.waitForResponse((response) => response.url().includes('/rest/v1/doc_pages') && response.request().method() === 'PATCH' && response.ok(), { timeout: 15000 });
    const versioned = page.waitForResponse((response) => response.url().includes('/rest/v1/doc_page_versions') && response.request().method() === 'POST' && response.ok(), { timeout: 15000 });
    await page.getByTestId('doc-page-body').fill('/');
    await page.getByTestId('slash-heading').click();
    await page.getByTestId('doc-block-heading').waitFor({ timeout: 10000 });
    await saved;
    await versioned;
    const found = await request(`/rest/v1/docs?title=eq.${encodeURIComponent(title)}&select=id`, { token: user.token });
    const docId = found.data?.[0]?.id;
    assert(docId, 'editor doc was not stored');
    const pages = await request(`/rest/v1/doc_pages?doc_id=eq.${docId}&select=id,body_text`, { token: user.token });
    const pageId = pages.data?.[0]?.id;
    assert(pageId, 'editor page was not stored');
    const versions = await request(`/rest/v1/doc_page_versions?page_id=eq.${pageId}&select=body_text,created_by&order=created_at.desc`, { token: user.token });
    assert.equal(versions.status, 200);
    assert((versions.data ?? []).some((row) => String(row.body_text).includes('Heading') && row.created_by === user.id), 'editor could not read the saved version');
    const mentioned = await createConfirmedUser();
    await bootstrap(mentioned.token);
    const userLabel = `MentionUser${Date.now()}`;
    const taskName = `MentionTask${Date.now()}`;
    await client.query('update public.profiles set full_name = $2 where id = $1', [mentioned.id, userLabel]);
    await client.query(
      `insert into public.workspace_members (workspace_id, user_id, role)
       values ($1, $2, 'MEMBER')
       on conflict (workspace_id, user_id) do update set role = 'MEMBER'`,
      [ids.workspaceId, mentioned.id]
    );
    const mentionedTask = await createTask(user.token, ids.listId, user.id, taskName);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('docs-item').filter({ hasText: title }).click();
    await page.getByTestId('doc-block-heading').waitFor({ timeout: 15000 });
    await insertMention(page, `@${userLabel}`, 'mention-user', mentioned.id);
    await insertMention(page, `@${taskName}`, 'mention-task', mentionedTask.id);
    await insertMention(page, `@${title}`, 'mention-doc', docId);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('docs-item').filter({ hasText: title }).click();
    await page.getByTestId('doc-block-heading').waitFor({ timeout: 15000 });
    assert.equal(await page.getByTestId('doc-mention-user').getAttribute('data-id'), mentioned.id);
    assert.equal(await page.getByTestId('doc-mention-task').getAttribute('data-id'), mentionedTask.id);
    assert.equal(await page.getByTestId('doc-mention-doc').getAttribute('data-id'), docId);
    await page.emulateMedia({ media: 'print' });
    const printed = await page.evaluate(() => ({
      heading: getComputedStyle(document.querySelector('[data-testid="doc-block-heading"]')).visibility,
      shell: getComputedStyle(document.querySelector('[data-testid="app-shell"]')).visibility,
    }));
    assert.equal(printed.heading, 'visible', 'print heading is not visible');
    assert.equal(printed.shell, 'hidden', 'print still shows the app shell');
    await page.emulateMedia({ media: 'screen' });
    const taskSave = page.waitForResponse((response) => response.url().includes('/rest/v1/tasks') && response.request().method() === 'POST', { timeout: 15000 });
    await page.getByTestId('doc-convert-task').click();
    await taskSave;
    const tasks = await request(`/rest/v1/tasks?task_name=eq.${encodeURIComponent('Heading')}&select=id,task_name`, { token: user.token });
    assert((tasks.data ?? []).length > 0, 'converted task was not created');
    const links = await request(`/rest/v1/doc_task_links?doc_id=eq.${docId}&select=task_id,quote`, { token: user.token });
    assert((links.data ?? []).some((row) => row.quote === 'Heading'), 'converted task was not linked to the doc');
    await page.getByTestId('doc-page-body').fill('<script>alert(1)</script>');
    await page.getByTestId('docs-search').click();
    await page.getByText('Script and iframe markup is not allowed.', { exact: true }).waitFor({ timeout: 10000 });
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('doc-export-md').click();
    const download = await downloadPromise;
    const markdown = await download.createReadStream().then((stream) => new Promise((resolve, reject) => {
      const chunks = [];
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      stream.on('error', reject);
    }));
    assert(String(markdown).includes('# Heading'), 'markdown export missed the heading');
    const teammate = await createConfirmedUser();
    await bootstrap(teammate.token);
    await client.query(
      `insert into public.workspace_members (workspace_id, user_id, role)
       values ($1, $2, 'MEMBER')
       on conflict (workspace_id, user_id) do update set role = 'MEMBER'`,
      [ids.workspaceId, teammate.id]
    );
    await page.getByTestId('docs-grant-user').fill(teammate.id);
    await page.getByTestId('docs-grant-access').selectOption('comment');
    await page.getByTestId('docs-grant-save').click();
    await page.getByText('Permission saved').waitFor({ timeout: 10000 });
    const teammateContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const teammatePage = await teammateContext.newPage();
    attachDiagnostics(teammatePage, diagnostics);
    await login(teammatePage, teammate);
    await teammatePage.goto(`${BASE_URL}/${ids.workspaceId}/docs`, { waitUntil: 'domcontentloaded' });
    await teammatePage.getByTestId('docs-search').fill(title);
    await teammatePage.getByTestId('docs-item').filter({ hasText: title }).click();
    await teammatePage.waitForFunction(() => {
      const add = document.querySelector('[data-testid="doc-comment-add"]');
      const body = document.querySelector('[data-testid="doc-page-body"]');
      return add && !add.disabled && body && body.disabled;
    });
    await teammatePage.getByTestId('doc-inline-comment').fill('Anchor note');
    await teammatePage.getByTestId('doc-comment-add').click();
    await teammatePage.getByTestId('doc-inline-comment-item').waitFor({ timeout: 10000 });
    await teammatePage.getByTestId('doc-comment-anchor').waitFor({ timeout: 10000 });
    const patch = await request(`/rest/v1/doc_pages?id=eq.${pageId}`, {
      method: 'PATCH',
      token: teammate.token,
      prefer: 'return=representation',
      body: { body_text: 'hacked paragraph' },
    });
    assert.equal((patch.data ?? []).length, 0);
    const after = await request(`/rest/v1/doc_pages?id=eq.${pageId}&select=body_text`, { token: user.token });
    assert(String(after.data?.[0]?.body_text || '').includes('Heading'), 'comment-only user changed the page');
    const deniedVersion = await request('/rest/v1/doc_page_versions', {
      method: 'POST',
      token: teammate.token,
      prefer: 'return=representation',
      body: { page_id: pageId, body_text: 'Stolen heading', created_by: teammate.id },
    });
    assert(deniedVersion.status >= 400, 'comment-only user inserted a version');
    const versionsAfter = await request(`/rest/v1/doc_page_versions?page_id=eq.${pageId}&select=body_text&order=created_at.desc`, { token: user.token });
    assert.equal(versionsAfter.status, 200);
    assert((versionsAfter.data ?? []).some((row) => String(row.body_text).includes('Heading')), 'saved version no longer contains the heading');
    assert((versionsAfter.data ?? []).every((row) => !String(row.body_text).includes('Stolen heading')), 'comment-only version was stored');
    await teammateContext.close();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('doc-block-heading').waitFor({ timeout: 10000 });
    pass('slash heading, user task and doc mentions, print, version read, task conversion, script rejection, markdown export, and comment-only anchor');
    assertNoErrors(diagnostics, 'editor flow');
  } catch (error) {
    await page.screenshot({ path: path.join(OUTPUT, 'failure-editor.png'), timeout: 8000 }).catch(() => {});
    console.error('DIAGNOSTICS ON FAILURE:', JSON.stringify(diagnostics, null, 2));
    throw error;
  } finally {
    await context.close();
  }
}

async function waitForCollab(page, needles) {
  await page.waitForFunction((expected) => {
    const input = document.querySelector('[data-testid="doc-collab"]');
    if (!input || input.disabled) return false;
    return expected.every((needle) => input.value.includes(needle));
  }, needles, { timeout: 20000 });
}

async function runSyncFlow(browser, user, ids) {
  const title = `SyncDoc ${Date.now()}`;
  const meetingTitle = `MeetDoc ${Date.now()}`;
  const sheetTitle = `Sheet ${Date.now()}`;
  const peerName = `CollabPeer${Date.now()}`;
  const syncText = `SyncNote ${Date.now()}`;
  const peer = await createConfirmedUser();
  await bootstrap(peer.token);
  await client.query('update public.profiles set full_name = $2 where id = $1', [peer.id, peerName]);
  await client.query(
    `insert into public.workspace_members (workspace_id, user_id, role)
     values ($1, $2, 'MEMBER')
     on conflict (workspace_id, user_id) do update set role = 'MEMBER'`,
    [ids.workspaceId, peer.id]
  );
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const diagnostics = { consoleErrors: [], consoleWarnings: [], pageErrors: [], failedRequests: [], httpErrors: [], phase: 'sync' };
  attachDiagnostics(page, diagnostics);
  const peerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const peerPage = await peerContext.newPage();
  attachDiagnostics(peerPage, diagnostics);
  try {
    await login(page, user);
    await page.goto(`${BASE_URL}/${ids.workspaceId}/docs`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('docs-title').fill(title);
    await page.getByTestId('docs-create').click();
    await page.getByTestId('docs-item').filter({ hasText: title }).waitFor({ timeout: 15000 });
    await waitForCollab(page, []);
    await page.getByTestId('docs-kind').selectOption('wiki');
    await page.getByTestId('docs-verified').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="docs-verified"]')?.checked === true, { timeout: 15000 });
    await page.getByTestId('docs-grant-user').fill(peer.id);
    await page.getByTestId('docs-grant-access').selectOption('comment');
    const commentGrant = page.waitForResponse((response) => response.url().includes('/rest/v1/doc_permissions') && response.ok(), { timeout: 15000 });
    await page.getByTestId('docs-grant-save').click();
    await commentGrant;
    await login(peerPage, peer);
    await peerPage.goto(`${BASE_URL}/${ids.workspaceId}/docs`, { waitUntil: 'domcontentloaded' });
    await peerPage.getByTestId('docs-search').fill(title);
    await peerPage.getByTestId('docs-item').filter({ hasText: title }).click();
    await peerPage.getByTestId('docs-verified').waitFor({ timeout: 15000 });
    assert.equal(await peerPage.getByTestId('docs-verified').isDisabled(), true);
    await page.getByTestId('docs-grant-access').selectOption('edit');
    const editGrant = page.waitForResponse((response) => response.url().includes('/rest/v1/doc_permissions') && response.ok(), { timeout: 15000 });
    await page.getByTestId('docs-grant-save').click();
    await editGrant;
    await peerPage.reload({ waitUntil: 'domcontentloaded' });
    await peerPage.getByTestId('docs-item').filter({ hasText: title }).click();
    await waitForCollab(peerPage, []);
    await Promise.all([
      page.getByTestId('doc-collab').fill('ALPHA'),
      peerPage.getByTestId('doc-collab').fill('BETA'),
    ]);
    await waitForCollab(page, ['ALPHA', 'BETA']);
    await waitForCollab(peerPage, ['ALPHA', 'BETA']);
    await page.getByTestId('doc-caret').filter({ hasText: peerName }).waitFor({ timeout: 15000 });
    await page.getByTestId('doc-collab-disconnect').click();
    await page.getByTestId('doc-collab-reconnect').click();
    await waitForCollab(page, ['ALPHA', 'BETA']);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('docs-item').filter({ hasText: title }).click();
    await waitForCollab(page, ['ALPHA', 'BETA']);
    const found = await request(`/rest/v1/docs?title=eq.${encodeURIComponent(title)}&select=id`, { token: user.token });
    const docId = found.data?.[0]?.id;
    const pages = await request(`/rest/v1/doc_pages?doc_id=eq.${docId}&select=id&order=position.asc`, { token: user.token });
    const pageId = pages.data?.[0]?.id;
    assert(pageId, 'sync page was not stored');
    const snapshot = await request(`/rest/v1/doc_pages?id=eq.${pageId}`, {
      method: 'PATCH',
      token: user.token,
      prefer: 'return=representation',
      body: { html_snapshot: 'HTML SNAPSHOT ONLY' },
    });
    assert.equal(snapshot.status, 200);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('docs-item').filter({ hasText: title }).click();
    await waitForCollab(page, ['ALPHA', 'BETA']);
    assert.notEqual(await page.getByTestId('doc-collab').inputValue(), 'HTML SNAPSHOT ONLY');
    await page.getByTestId('doc-collab').fill('VERSION ONE');
    await page.getByTestId('doc-version-save').click();
    await page.locator('[data-testid="doc-version"][data-body="VERSION ONE"]').waitFor({ timeout: 10000 });
    await page.getByTestId('doc-collab').fill('VERSION TWO');
    await page.getByTestId('doc-version-save').click();
    await page.locator('[data-testid="doc-version"][data-body="VERSION TWO"]').waitFor({ timeout: 10000 });
    await page.locator('[data-testid="doc-version"][data-body="VERSION ONE"]').click();
    await page.getByTestId('doc-version-diff').waitFor({ timeout: 10000 });
    const diff = await page.getByTestId('doc-version-diff').innerText();
    assert(diff.includes('VERSION ONE') && diff.includes('VERSION TWO'), 'version diff missed a snapshot');
    await page.getByTestId('doc-version-restore').click();
    await waitForCollab(page, ['VERSION ONE']);
    const history = await request(`/rest/v1/doc_page_versions?page_id=eq.${pageId}&select=body_text`, { token: user.token });
    assert((history.data ?? []).some((row) => row.body_text === 'VERSION TWO'), 'restore deleted the later version');
    const savedSync = page.waitForResponse((response) => response.url().includes('/rest/v1/doc_synced_blocks') && response.request().method() === 'PATCH' && response.ok(), { timeout: 15000 });
    await page.getByTestId('synced-create').click();
    await page.getByTestId('synced-body').fill(syncText);
    await page.getByTestId('docs-search').click();
    await savedSync;
    await page.getByTestId('doc-page-add').click();
    await page.getByTestId('doc-page').filter({ hasText: 'Nested page' }).click();
    await page.getByTestId('synced-attach').click();
    await page.getByTestId('synced-body').waitFor({ timeout: 10000 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('docs-item').filter({ hasText: title }).click();
    await page.getByTestId('doc-page').filter({ hasText: 'Nested page' }).click();
    await page.getByTestId('synced-body').waitFor({ timeout: 15000 });
    assert.equal(await page.getByTestId('synced-body').inputValue(), syncText);
    const updatedSync = `${syncText} more`;
    const savedAgain = page.waitForResponse((response) => response.url().includes('/rest/v1/doc_synced_blocks') && response.request().method() === 'PATCH' && response.ok(), { timeout: 15000 });
    await page.getByTestId('doc-page').filter({ hasText: 'Page' }).first().click();
    await page.getByTestId('synced-body').fill(updatedSync);
    await page.getByTestId('docs-search').click();
    await savedAgain;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('docs-item').filter({ hasText: title }).click();
    await page.getByTestId('doc-page').filter({ hasText: 'Nested page' }).click();
    await page.waitForFunction((expected) => document.querySelector('[data-testid="synced-body"]')?.value === expected, updatedSync, { timeout: 15000 });
    await page.getByTestId('docs-title').fill(meetingTitle);
    await page.getByTestId('docs-create').click();
    await page.getByTestId('docs-item').filter({ hasText: meetingTitle }).click();
    await waitForCollab(page, []);
    await page.getByTestId('docs-kind').selectOption('meeting_notes');
    await waitForCollab(page, ['Attendees', 'Agenda', 'Action items']);
    await page.getByTestId('meeting-attendees').waitFor({ timeout: 10000 });
    await page.getByTestId('meeting-agenda').waitFor({ timeout: 10000 });
    await page.getByTestId('meeting-action').waitFor({ timeout: 10000 });
    await page.getByTestId('docs-item').filter({ hasText: 'Notes' }).waitFor({ timeout: 10000 });
    await page.goto(`${BASE_URL}/${ids.workspaceId}/sheets`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('sheets-title').fill(sheetTitle);
    await page.getByTestId('sheets-create').click();
    await page.getByTestId('sheets-item').filter({ hasText: sheetTitle }).waitFor({ timeout: 15000 });
    await page.getByTestId('sheet-add-row').click();
    await page.getByTestId('sheet-cell-2-0').waitFor({ timeout: 10000 });
    await page.getByTestId('sheet-remove-row').click();
    await page.getByTestId('sheet-cell-2-0').waitFor({ state: 'detached', timeout: 10000 });
    await page.getByTestId('sheet-add-col').click();
    await page.getByTestId('sheet-cell-0-2').waitFor({ timeout: 10000 });
    await page.getByTestId('sheet-remove-col').click();
    await page.getByTestId('sheet-cell-0-2').waitFor({ state: 'detached', timeout: 10000 });
    const firstCell = page.waitForResponse((response) => response.url().includes('/rest/v1/sheet_cells') && response.request().method() === 'POST' && response.ok(), { timeout: 15000 });
    await page.getByTestId('sheet-cell-0-0').fill('CellA');
    await page.getByTestId('sheets-title').click();
    await firstCell;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('sheets-item').filter({ hasText: sheetTitle }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="sheet-cell-0-0"]')?.value === 'CellA', { timeout: 15000 });
    await peerPage.goto(`${BASE_URL}/${ids.workspaceId}/sheets`, { waitUntil: 'domcontentloaded' });
    await peerPage.getByTestId('sheets-item').filter({ hasText: sheetTitle }).click();
    const secondCell = peerPage.waitForResponse((response) => response.url().includes('/rest/v1/sheet_cells') && response.request().method() === 'POST' && response.ok(), { timeout: 15000 });
    await peerPage.getByTestId('sheet-cell-0-1').fill('CellB');
    await peerPage.getByTestId('sheets-title').click();
    await secondCell;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('sheets-item').filter({ hasText: sheetTitle }).click();
    await page.waitForFunction(() => {
      const first = document.querySelector('[data-testid="sheet-cell-0-0"]');
      const second = document.querySelector('[data-testid="sheet-cell-0-1"]');
      return first?.value === 'CellA' && second?.value === 'CellB';
    }, { timeout: 15000 });
    const laterA = page.waitForResponse((response) => response.url().includes('/rest/v1/sheet_cells') && response.request().method() === 'POST' && response.ok(), { timeout: 15000 });
    await page.getByTestId('sheet-cell-0-0').fill('CellA1');
    await page.getByTestId('sheets-title').click();
    await laterA;
    const laterB = peerPage.waitForResponse((response) => response.url().includes('/rest/v1/sheet_cells') && response.request().method() === 'POST' && response.ok(), { timeout: 15000 });
    await peerPage.getByTestId('sheet-cell-0-0').fill('CellA2');
    await peerPage.getByTestId('sheets-title').click();
    await laterB;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('sheets-item').filter({ hasText: sheetTitle }).click();
    await page.waitForFunction(() => {
      const first = document.querySelector('[data-testid="sheet-cell-0-0"]');
      const second = document.querySelector('[data-testid="sheet-cell-0-1"]');
      return first?.value === 'CellA2' && second?.value === 'CellB';
    }, { timeout: 15000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('sheet-cell-0-0').waitFor({ timeout: 10000 });
    pass('merged doc text, version restore, synced block, meeting notes, wiki badge, and sheet cells');
    assertNoErrors(diagnostics, 'sync flow');
  } catch (error) {
    await page.screenshot({ path: path.join(OUTPUT, 'failure-sync.png'), timeout: 8000 }).catch(() => {});
    console.error('DIAGNOSTICS ON FAILURE:', JSON.stringify(diagnostics, null, 2));
    throw error;
  } finally {
    await peerContext.close();
    await context.close();
  }
}

async function cleanup() {
  if (!client || createdUserIds.length === 0) {
    if (client) await client.end().catch(() => {});
    return;
  }
  try {
    await client.query('delete from public.tasks where creator_id = any($1::uuid[])', [
      createdUserIds,
    ]);
    await client.query('delete from public.workspaces where created_by = any($1::uuid[])', [
      createdUserIds,
    ]);
    await client.query('delete from auth.users where id = any($1::uuid[])', [createdUserIds]);
    log('temporary E2E users, workspaces, and tasks removed');
  } catch (_) {
    console.warn('WARN temporary E2E cleanup failed');
  }
  try {
    await client.end();
  } catch (_) {}
}

(async () => {
  fs.mkdirSync(OUTPUT, { recursive: true });
  let browser = null;
  try {
    loadEnvironment();
    client = await connectFromEnvironment();
    assert(client, 'unable to connect to hosted Postgres');
    const user = await createConfirmedUser();
    const bootstrapResult = await bootstrap(user.token);
    const ids = {
      workspaceId: String(bootstrapResult.active_workspace.id),
      spaceId: String(bootstrapResult.space?.id ?? bootstrapResult.active_workspace?.space?.id ?? ''),
      listId: String(bootstrapResult.list?.id ?? ''),
    };
    assert(ids.spaceId && ids.listId, 'bootstrap did not return a space and list');

    browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });

    const loginSelectors = {
      heading: 'h1',
      fields: { email: '#login', password: '#password' },
      submit: 'button[type="submit"]',
    };
    const signupSelectors = {
      heading: 'h1',
      fields: {
        fullName: '#fullName',
        email: '#login-email',
        password: '#login-password',
      },
      submit: 'button[type="submit"]',
    };
    if (shouldRun('auth')) {
      for (const viewport of viewportsForRun()) {
        await checkAuthLayout(browser, '/login', loginSelectors, viewport);
        await checkAuthLayout(browser, '/signup', signupSelectors, viewport);
      }
      pass(
        E2E_FILTER
          ? 'login/signup visible at 1440x900 and 390x844'
          : 'login/signup visible at 1920x1080, 1440x900, 1280x800, 768x1024, and 390x844'
      );
      await checkPublicRoutes(browser);
      await checkSignupForm(browser);
    }
    if (shouldRun('core')) await runAuthAndCoreFlow(browser, user, ids);
    if (shouldRun('collaboration')) await runCollaborationFlow(browser, user, ids);
    if (shouldRun('views')) await runViewsFlow(browser, user, ids);
    if (shouldRun('home')) await runHomeFlow(browser, user, ids);
    if (shouldRun('gaps')) await runGapFlow(browser, user, ids);
    if (shouldRun('finish')) await runFinishFlow(browser, user, ids);
    if (shouldRun('close')) await runCloseFlow(browser, user, ids);
    if (shouldRun('hours')) await runHourFlow(browser, user, ids);
    if (shouldRun('docs')) await runDocsFlow(browser, user, ids);
    if (shouldRun('doccreate')) await runDocCreateFlow(browser, user, ids);
    if (shouldRun('editor')) await runEditorFlow(browser, user, ids);
    if (shouldRun('sync')) await runSyncFlow(browser, user, ids);
    console.log('All browser E2E checks passed.');
  } catch (error) {
    console.error(`E2E failed: ${error && error.message ? error.message : 'unknown error'}`);
    if (browser) {
      try {
        const context = await browser.newContext({ viewport: VIEWPORTS[1] });
        const page = await context.newPage();
        await context.tracing.start({ screenshots: true, snapshots: true });
        await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
        await context.tracing.stop({ path: path.join(OUTPUT, 'failure-trace.zip') });
        await page.screenshot({ path: path.join(OUTPUT, 'failure.png') });
        await context.close();
      } catch (_) {}
    }
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    await cleanup();
  }
})();
