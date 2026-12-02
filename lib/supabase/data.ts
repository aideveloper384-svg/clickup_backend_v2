import { createClient } from "./client";
import { friendlyErrorMessage, requireCurrentUserId } from "./auth";
import {
  legacyDateToMinutes,
  mapList,
  mapProfile,
  mapSpace,
  mapSubtask,
  mapTask,
  mapUserAssociation,
  mapWorkspace,
  priorityToDb,
  roleToDb,
  statusToDb,
} from "./mappers";
import type {
  List,
  Role,
  Space,
  Tag,
  Task,
  User,
  UserAssociation,
  Workspace,
} from "@/app/server-actions/types";

type AnyRow = Record<string, unknown>;

function rows<T = AnyRow>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function first<T = AnyRow>(value: unknown): T | null {
  const list = rows<T>(value);
  return list[0] ?? null;
}

function assertOk(error: { message?: string } | null, fallback: string) {
  if (error) throw new Error(error.message || fallback);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function normalizedEmail(email: string) {
  return email.trim().toLowerCase();
}

async function workspaceIdForSpace(spaceId: string): Promise<string | null> {
  if (!spaceId) return null;
  const supabase = createClient();
  const { data, error } = await supabase
    .from("spaces")
    .select("workspace_id")
    .eq("id", spaceId)
    .maybeSingle();
  assertOk(error, "Could not verify the space.");
  return data ? String(data.workspace_id) : null;
}

async function workspaceIdForList(listId: string): Promise<string | null> {
  if (!listId) return null;
  const supabase = createClient();
  const { data, error } = await supabase
    .from("lists")
    .select("space_id, spaces!inner(workspace_id)")
    .eq("id", listId)
    .maybeSingle();
  assertOk(error, "Could not verify the list.");
  if (!data) return null;
  const spaces = data.spaces as unknown as AnyRow | AnyRow[] | null;
  const space = Array.isArray(spaces) ? spaces[0] : spaces;
  return space ? String(space.workspace_id) : null;
}

/** Co-member profile fields are exposed only through this member-checked RPC. */
export async function listWorkspaceProfiles(workspaceId: string): Promise<User[]> {
  if (!workspaceId) return [];
  const supabase = createClient();
  const { data, error } = await supabase.rpc("list_workspace_profiles", {
    p_workspace_id: workspaceId,
  });
  assertOk(error, "Could not load workspace members.");
  return rows(data).map(mapProfile);
}

async function assigneesByTask(workspaceId: string, taskIds: string[]) {
  const result = new Map<string, User[]>();
  if (!workspaceId || taskIds.length === 0) return result;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("task_assignees")
    .select("task_id, user_id")
    .in("task_id", taskIds);
  assertOk(error, "Could not load task assignees.");

  const profiles = await listWorkspaceProfiles(workspaceId);
  const byId = new Map(profiles.map((profile) => [profile.id, profile]));

  for (const row of rows<AnyRow>(data)) {
    const taskId = String(row.task_id);
    const profile = byId.get(String(row.user_id));
    if (!profile) continue;
    const current = result.get(taskId) ?? [];
    if (!current.some((item) => item.id === profile.id)) current.push(profile);
    result.set(taskId, current);
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Profiles                                                                   */
/* -------------------------------------------------------------------------- */

export async function getProfileById(userId: string): Promise<User | undefined> {
  const currentUserId = await requireCurrentUserId();
  const supabase = createClient();

  if (!userId || userId === currentUserId) {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", currentUserId)
      .maybeSingle();
    assertOk(error, "Could not load the profile.");
    return data ? mapProfile(data as AnyRow) : undefined;
  }

  // Other users are visible only through a workspace both users belong to.
  const { data: sharedMemberships, error: membershipError } = await supabase
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .limit(1);
  assertOk(membershipError, "Could not verify workspace membership.");

  const membership = first<AnyRow>(sharedMemberships);
  if (!membership) return undefined;

  const profiles = await listWorkspaceProfiles(String(membership.workspace_id));
  return profiles.find((profile) => profile.id === userId);
}

export async function upsertOwnProfile(input: {
  fullName?: string;
  email?: string;
  activeWorkspace?: string;
  avatarUrl?: string;
}): Promise<User> {
  const userId = await requireCurrentUserId();
  const supabase = createClient();

  const patch: AnyRow = { id: userId };
  if (input.fullName !== undefined) patch.full_name = input.fullName;
  if (input.email !== undefined) patch.email = normalizedEmail(input.email);
  if (input.avatarUrl !== undefined) patch.avatar_url = input.avatarUrl;

  const { data, error } = await supabase
    .from("profiles")
    .upsert(patch, { onConflict: "id" })
    .select("*")
    .single();
  assertOk(error, "Could not save the profile.");

  if (input.activeWorkspace) {
    const { error: rpcError } = await supabase.rpc("set_active_workspace", {
      p_workspace_id: input.activeWorkspace,
    });
    assertOk(rpcError, "Could not change the active workspace.");
  }

  return mapProfile(data as AnyRow);
}

export async function getOwnProfile(): Promise<User | undefined> {
  return getProfileById(await requireCurrentUserId());
}

export async function getUsersForActiveWorkspace(): Promise<User[]> {
  const profile = await getOwnProfile();
  if (!profile?.activeWorkspace) return profile ? [profile] : [];
  return listWorkspaceProfiles(profile.activeWorkspace);
}

export async function updateOwnProfile(input: {
  userId?: string;
  fullName?: string;
  lastActive?: unknown;
  activeWorkspace?: string;
}): Promise<User | undefined> {
  const currentUserId = await requireCurrentUserId();
  if (input.userId && input.userId !== currentUserId) {
    throw new Error("You can only update your own profile.");
  }

  const patch: AnyRow = {};
  if (input.fullName) patch.full_name = input.fullName;

  // `updated_at` is maintained by the profiles_set_updated_at trigger and is
  // intentionally not grantable to callers. A last-active touch rewrites the
  // caller's own full_name with its current value so the trigger can advance
  // updated_at without weakening the column grants or RLS policies.
  if (input.lastActive && Object.keys(patch).length === 0) {
    const currentProfile = await getOwnProfile();
    patch.full_name = currentProfile?.signUpFullName ?? null;
  }

  if (Object.keys(patch).length > 0) {
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update(patch)
      .eq("id", currentUserId);
    assertOk(error, "Could not update the profile.");
  }

  if (input.activeWorkspace) {
    const supabase = createClient();
    const { error } = await supabase.rpc("set_active_workspace", {
      p_workspace_id: input.activeWorkspace,
    });
    assertOk(error, "Could not change the active workspace.");
  }

  return getOwnProfile();
}

/* -------------------------------------------------------------------------- */
/* Workspaces and memberships                                                 */
/* -------------------------------------------------------------------------- */

export async function createNewWorkspace(
  name: string,
  description: string
): Promise<Workspace> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("create_workspace", {
    p_name: name,
    p_description: description,
  });
  assertOk(error, "Could not create the workspace.");
  if (!data) throw new Error("Workspace creation did not return a workspace.");
  return mapWorkspace(data as AnyRow);
}

export async function getWorkspaces(): Promise<Workspace[]> {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("workspaces")
    .select("id, name, description, created_at, updated_at, workspace_members!inner(user_id)")
    .eq("workspace_members.user_id", userId)
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load workspaces.");
  return rows(data).map(mapWorkspace);
}

export async function getWorkspace(workspaceId: string): Promise<Workspace | undefined> {
  if (!workspaceId) return undefined;
  const supabase = createClient();
  const { data, error } = await supabase
    .from("workspaces")
    .select("*")
    .eq("id", workspaceId)
    .maybeSingle();
  assertOk(error, "Could not load the workspace.");
  return data ? mapWorkspace(data as AnyRow) : undefined;
}

export async function getMemberships(userId?: string): Promise<UserAssociation[]> {
  const currentUserId = await requireCurrentUserId();
  if (userId && userId !== currentUserId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("workspace_members")
    .select("id, workspace_id, user_id, role, joined_at")
    .eq("user_id", currentUserId)
    .order("joined_at", { ascending: true });
  assertOk(error, "Could not load memberships.");
  const profiles = await listWorkspaceProfiles(
    first<AnyRow>(data) ? String(first<AnyRow>(data)!.workspace_id) : ""
  );
  return rows<AnyRow>(data).map((row) => {
    const profileRow = profiles.find((profile) => profile.id === row.user_id);
    return mapUserAssociation(
      row,
      profileRow
        ? {
            email: profileRow.signUpEmail,
            full_name: profileRow.signUpFullName,
          }
        : undefined
    );
  });
}

export async function getMembershipsForWorkspace(workspaceId: string): Promise<UserAssociation[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("workspace_members")
    .select("id, workspace_id, user_id, role, joined_at")
    .eq("workspace_id", workspaceId)
    .order("joined_at", { ascending: true });
  assertOk(error, "Could not load workspace members.");
  const profiles = await listWorkspaceProfiles(workspaceId);
  return rows<AnyRow>(data).map((row) => {
    const profile = profiles.find((item) => item.id === row.user_id);
    return mapUserAssociation(
      row,
      profile
        ? { email: profile.signUpEmail, full_name: profile.signUpFullName }
        : undefined
    );
  });
}

export async function getWorkspaceProfiles(workspaceId: string): Promise<User[]> {
  return listWorkspaceProfiles(workspaceId);
}

export async function updateMembership(
  membershipId: string,
  role?: Role,
  _userEmail?: string,
  _userFullName?: string,
  _userId?: string
) {
  void _userEmail;
  void _userFullName;
  void _userId;
  const supabase = createClient();
  const patch: Record<string, string> = {};
  if (role) patch.role = roleToDb(role);
  if (Object.keys(patch).length === 0) return;
  const { error } = await supabase
    .from("workspace_members")
    .update(patch)
    .eq("id", membershipId);
  assertOk(error, "Could not update the membership.");
}

export async function removeMembership(membershipId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("workspace_members")
    .delete()
    .eq("id", membershipId);
  assertOk(error, "Could not remove the member.");
}

export async function removeMembershipByUserId(userId: string) {
  const supabase = createClient();
  const currentUserId = await requireCurrentUserId();
  const target = userId || currentUserId;
  const { error } = await supabase
    .from("workspace_members")
    .delete()
    .eq("user_id", target);
  assertOk(error, "Could not remove the member.");
}

/* -------------------------------------------------------------------------- */
/* Invitations                                                                */
/* -------------------------------------------------------------------------- */

export async function inviteToWorkspace(input: {
  email: string;
  role: Role | string;
  workspaceId?: string;
}) {
  const userId = await requireCurrentUserId();
  let workspaceId = input.workspaceId;
  if (!workspaceId) {
    const profile = await getOwnProfile();
    workspaceId = profile?.activeWorkspace;
  }
  if (!workspaceId) throw new Error("No active workspace is selected.");

  const supabase = createClient();
  const { data, error } = await supabase
    .from("invitations")
    .insert({
      workspace_id: workspaceId,
      email: normalizedEmail(input.email),
      role: roleToDb(input.role),
      invited_by: userId,
    })
    .select("id, workspace_id, email, role, status, expires_at, created_at")
    .single();
  assertOk(error, "Could not create the invitation.");
  return data as AnyRow;
}

export async function acceptInvitation(token: string) {
  if (!token) throw new Error("Invitation token is required.");
  const supabase = createClient();
  const { data, error } = await supabase.rpc("accept_workspace_invitation", {
    p_token: token,
  });
  assertOk(error, "Could not accept this invitation.");
  return data as AnyRow;
}

export async function getPendingInvitationsForCurrentUser() {
  const user = await getCurrentUserEmail();
  if (!user) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("invitations")
    .select("id, workspace_id, email, role, status, expires_at, created_at")
    .eq("email", normalizedEmail(user))
    .eq("status", "PENDING");
  assertOk(error, "Could not load invitations.");
  return rows(data);
}

async function getCurrentUserEmail(): Promise<string | null> {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  return data.user?.email ?? null;
}

/* -------------------------------------------------------------------------- */
/* Spaces                                                                     */
/* -------------------------------------------------------------------------- */

export async function createNewSpace(
  formData: Pick<Space, "name" | "isPrivate" | "desc" | "icon">,
  workspaceId: string
): Promise<{ id: string }> {
  await requireCurrentUserId();
  if (!workspaceId) throw new Error("A workspace is required to create a space.");
  const supabase = createClient();
  const { data, error } = await supabase
    .from("spaces")
    .insert({
      workspace_id: workspaceId,
      name: formData.name,
      description: formData.desc ?? "",
      is_private: formData.isPrivate,
      icon_active_color: formData.icon?.activeColor ?? "indigo-500",
      icon_name: formData.icon?.selectedIconName ?? "",
    })
    .select("id")
    .single();
  assertOk(error, "Could not create the space.");
  if (!data) throw new Error("Could not create the space.");
  return { id: String(data.id) };
}

export async function getSpaces(workspaceId: string): Promise<Space[]> {
  if (!workspaceId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("spaces")
    .select("*")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load spaces.");
  return rows(data).map(mapSpace);
}

export async function updateExistingSpace(
  workspaceId: string,
  spaceName: string,
  spaceId: string,
  isPrivate: boolean
) {
  const supabase = createClient();
  const { error } = await supabase
    .from("spaces")
    .update({ name: spaceName, is_private: isPrivate })
    .eq("id", spaceId)
    .eq("workspace_id", workspaceId);
  assertOk(error, "Could not update the space.");
}

export async function deleteExistingSpace(workspaceId: string, spaceId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("spaces")
    .delete()
    .eq("id", spaceId)
    .eq("workspace_id", workspaceId);
  assertOk(error, "Could not delete the space.");
}

/* -------------------------------------------------------------------------- */
/* Lists                                                                      */
/* -------------------------------------------------------------------------- */

export async function createNewList(
  workspaceId: string,
  listName: string,
  spaceId: string,
  isPrivate: boolean
): Promise<{ id: string }> {
  const actualWorkspaceId = await workspaceIdForSpace(spaceId);
  if (!actualWorkspaceId || (workspaceId && actualWorkspaceId !== workspaceId)) {
    throw new Error("The selected space is not part of this workspace.");
  }
  const supabase = createClient();
  const { data, error } = await supabase
    .from("lists")
    .insert({ space_id: spaceId, name: listName, is_private: isPrivate })
    .select("id")
    .single();
  assertOk(error, "Could not create the list.");
  if (!data) throw new Error("Could not create the list.");
  return { id: String(data.id) };
}

export async function getLists(workspaceId: string, spaceId: string): Promise<List[]> {
  if (!spaceId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("lists")
    .select("*, spaces!inner(workspace_id)")
    .eq("space_id", spaceId)
    .eq("spaces.workspace_id", workspaceId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load lists.");
  return rows(data).map(mapList);
}

export async function updateExistingList(
  workspaceId: string,
  listName: string,
  spaceId: string,
  isPrivate: boolean,
  listId: string
) {
  const actualWorkspaceId = await workspaceIdForSpace(spaceId);
  if (!actualWorkspaceId || (workspaceId && actualWorkspaceId !== workspaceId)) {
    throw new Error("The selected space is not part of this workspace.");
  }
  const supabase = createClient();
  const { error } = await supabase
    .from("lists")
    .update({ name: listName, is_private: isPrivate })
    .eq("id", listId)
    .eq("space_id", spaceId);
  assertOk(error, "Could not update the list.");
}

export async function deleteExistingList(
  workspaceId: string,
  listId: string,
  spaceId: string
) {
  const actualWorkspaceId = await workspaceIdForSpace(spaceId);
  if (!actualWorkspaceId || (workspaceId && actualWorkspaceId !== workspaceId)) {
    throw new Error("The selected space is not part of this workspace.");
  }
  const supabase = createClient();
  const { error } = await supabase
    .from("lists")
    .delete()
    .eq("id", listId)
    .eq("space_id", spaceId);
  assertOk(error, "Could not delete the list.");
}

/* -------------------------------------------------------------------------- */
/* Tasks                                                                      */
/* -------------------------------------------------------------------------- */

async function validateTaskLocation(
  workspaceId: string,
  spaceId: string,
  listId: string
) {
  const actualWorkspaceId = await workspaceIdForList(listId);
  if (!actualWorkspaceId || (workspaceId && actualWorkspaceId !== workspaceId)) {
    throw new Error("The selected list is not part of this workspace.");
  }
  const supabase = createClient();
  const { data, error } = await supabase
    .from("lists")
    .select("space_id")
    .eq("id", listId)
    .maybeSingle();
  assertOk(error, "Could not verify the list.");
  if (spaceId && data && String(data.space_id) !== spaceId) {
    throw new Error("The selected list is not part of this space.");
  }
  return actualWorkspaceId;
}

export async function createNewTask(
  formData: Task,
  workspaceId: string,
  spaceId: string,
  listId: string
): Promise<{ id: string }> {
  const creatorId = await requireCurrentUserId();
  const actualWorkspaceId = await validateTaskLocation(workspaceId, spaceId, listId);
  const supabase = createClient();

  const { data, error } = await supabase
    .from("tasks")
    .insert({
      list_id: listId,
      creator_id: creatorId,
      task_name: formData.taskName,
      details: formData.details ?? "",
      status: statusToDb(formData.status),
      status_group: formData.statusGroup ?? undefined,
      status_label: formData.statusLabel ?? undefined,
      priority: priorityToDb(formData.priority),
      start_date: formData.startDate?.toISOString?.() ?? null,
      due_date: formData.dueDate?.toISOString?.() ?? null,
      time_estimate_minutes:
        formData.timeEstimateMinutes ?? legacyDateToMinutes(formData.timeEstimate),
      duration_minutes: formData.durationMinutes ?? null,
      is_private: Boolean(formData.isPrivate),
      recurrence_rule: formData.recurrenceRule ?? null,
      position: formData.position ?? 0,
    })
    .select("id")
    .single();
  assertOk(error, "Could not create the task.");
  if (!data) throw new Error("Could not create the task.");

  const taskId = String(data.id);
  for (const assignee of formData.assignees ?? []) {
    if (!assignee?.id) continue;
    const { error: assigneeError } = await supabase.from("task_assignees").insert({
      task_id: taskId,
      user_id: assignee.id,
    });
    assertOk(assigneeError, "Could not assign a user to the task.");
  }

  // Keep the workspace reference available to callers that inspect the result.
  void actualWorkspaceId;
  return { id: taskId };
}

async function tagsByTask(taskIds: string[]) {
  const result = new Map<string, Tag[]>();
  if (taskIds.length === 0) return result;
  const supabase = createClient();
  const { data, error } = await supabase
    .from("task_tags")
    .select("task_id, tags!inner(id, workspace_id, name, color)")
    .in("task_id", taskIds);
  if (error) return result;
  for (const row of rows<AnyRow>(data)) {
    const taskId = String(row.task_id);
    const tagObj = Array.isArray(row.tags) ? row.tags[0] : row.tags;
    if (!tagObj) continue;
    const current = result.get(taskId) ?? [];
    current.push({
      id: asString((tagObj as AnyRow).id),
      workspaceId: asString((tagObj as AnyRow).workspace_id),
      name: asString((tagObj as AnyRow).name),
      color: asString((tagObj as AnyRow).color) || "#6366f1",
    });
    result.set(taskId, current);
  }
  return result;
}

export async function getTasksByList(
  workspaceId: string,
  spaceId: string,
  listId: string
): Promise<Task[]> {
  await validateTaskLocation(workspaceId, spaceId, listId);
  const supabase = createClient();

  const { data: linkedRows } = await supabase
    .from("task_lists")
    .select("task_id")
    .eq("list_id", listId);
  const linkedIds = rows<AnyRow>(linkedRows).map((r) => String(r.task_id));

  let query = supabase
    .from("tasks")
    .select("*")
    .is("archived_at", null)
    .is("deleted_at", null)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  if (linkedIds.length > 0) {
    query = query.or(`list_id.eq.${listId},id.in.(${linkedIds.join(",")})`);
  } else {
    query = query.eq("list_id", listId);
  }

  const { data, error } = await query;
  assertOk(error, "Could not load tasks.");
  const taskIds = rows<AnyRow>(data).map((row) => String(row.id));
  const [assignees, tagsMap] = await Promise.all([
    assigneesByTask(workspaceId, taskIds),
    tagsByTask(taskIds),
  ]);
  return rows<AnyRow>(data).map((row) =>
    mapTask(row, assignees.get(String(row.id)) ?? [], {
      tags: tagsMap.get(String(row.id)) ?? [],
    })
  );
}

export async function getTaskAtLocation(
  workspaceId: string,
  spaceId: string,
  listId: string,
  taskId: string
): Promise<Task | undefined> {
  await validateTaskLocation(workspaceId, spaceId, listId);
  const supabase = createClient();
  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", taskId)
    .eq("list_id", listId)
    .maybeSingle();
  assertOk(error, "Could not load the task.");
  if (!data) return undefined;
  const [assignees, tagsMap] = await Promise.all([
    assigneesByTask(workspaceId, [taskId]),
    tagsByTask([taskId]),
  ]);
  return mapTask(data as AnyRow, assignees.get(taskId) ?? [], {
    tags: tagsMap.get(taskId) ?? [],
  });
}

export async function findTaskLocation(taskId: string) {
  if (!taskId) return null;
  const supabase = createClient();
  const { data, error } = await supabase
    .from("tasks")
    .select(
      "id, list_id, lists!tasks_list_id_fkey!inner(id, space_id, spaces!inner(workspace_id))"
    )
    .eq("id", taskId)
    .maybeSingle();
  assertOk(error, "Could not find the task location.");
  if (!data) return null;
  const lists = data.lists as unknown as AnyRow | AnyRow[] | null;
  const list = Array.isArray(lists) ? lists[0] : lists;
  const spaces = list?.spaces as unknown as AnyRow | AnyRow[] | null;
  const space = Array.isArray(spaces) ? spaces[0] : spaces;
  if (!list || !space) return null;
  return {
    workspaceId: String(space.workspace_id),
    spaceId: String(list.space_id),
    listId: String(list.id),
    taskId: String(data.id),
  };
}

export async function updateExistingTask(
  task: Task,
  workspaceId: string,
  spaceId: string,
  listId: string,
  taskId: string
) {
  await requireCurrentUserId();
  if (workspaceId && spaceId && listId) {
    await validateTaskLocation(workspaceId, spaceId, listId);
  }
  const supabase = createClient();
  const patch: AnyRow = {
    task_name: task.taskName,
    details: task.details ?? "",
    status: statusToDb(task.status),
    priority: priorityToDb(task.priority),
    due_date: task.dueDate?.toISOString?.() ?? null,
    time_estimate_minutes:
      task.timeEstimateMinutes ?? legacyDateToMinutes(task.timeEstimate),
  };
  if (task.startDate !== undefined) {
    patch.start_date = task.startDate?.toISOString?.() ?? null;
  }
  if (task.durationMinutes !== undefined) {
    patch.duration_minutes = task.durationMinutes;
  }
  if (task.statusGroup !== undefined) patch.status_group = task.statusGroup;
  if (task.statusLabel !== undefined) patch.status_label = task.statusLabel;
  if (task.isPrivate !== undefined) patch.is_private = task.isPrivate;
  if (task.recurrenceRule !== undefined) patch.recurrence_rule = task.recurrenceRule;

  const { error } = await supabase
    .from("tasks")
    .update(patch)
    .eq("id", taskId);
  assertOk(error, "Could not update the task.");

  const assigneeIds = (task.assignees ?? [])
    .map((assignee) => assignee?.id)
    .filter((id): id is string => Boolean(id));
  const { error: deleteError } = await supabase
    .from("task_assignees")
    .delete()
    .eq("task_id", taskId);
  assertOk(deleteError, "Could not update task assignees.");

  for (const userId of assigneeIds) {
    const { error: assigneeError } = await supabase
      .from("task_assignees")
      .insert({ task_id: taskId, user_id: userId });
    assertOk(assigneeError, "Could not update task assignees.");
  }
}

export async function deleteExistingTask(taskId: string) {
  const supabase = createClient();
  const { error } = await supabase.from("tasks").delete().eq("id", taskId);
  assertOk(error, "Could not delete the task.");
}

/* -------------------------------------------------------------------------- */
/* Subtasks                                                                   */
/* -------------------------------------------------------------------------- */

export async function addNewSubTask(input: {
  taskId: string;
  subTaskName: string;
  subTaskStatus?: string;
  dueDate?: Date | null;
  assignees?: string;
  timeEstimate?: string;
  priority?: string;
  details?: string;
}) {
  void input.assignees;
  const supabase = createClient();
  const { error } = await supabase.from("subtasks").insert({
    task_id: input.taskId,
    name: input.subTaskName,
    status: statusToDb(input.subTaskStatus ?? "To do"),
    priority: priorityToDb(input.priority ?? ""),
    details: input.details ?? "",
    due_date: input.dueDate?.toISOString?.() ?? null,
    time_estimate_minutes: legacyDateToMinutes(input.timeEstimate),
    position: 0,
  });
  assertOk(error, "Could not create the subtask.");
}

export async function getSubTasksForTask(taskId: string) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("subtasks")
    .select("*")
    .eq("task_id", taskId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load subtasks.");
  return rows(data).map(mapSubtask);
}

export async function updateExistingSubTask(
  selectedSubTaskId: string,
  patch: {
    subTaskName?: string;
    subTaskStatus?: string;
    dueDate?: Date | null;
    assignees?: string;
    timeEstimate?: string;
    priority?: string;
    details?: string;
  }
) {
  void patch.assignees;
  const dbPatch: AnyRow = {};
  if (patch.subTaskName !== undefined) dbPatch.name = patch.subTaskName;
  if (patch.subTaskStatus !== undefined) dbPatch.status = statusToDb(patch.subTaskStatus);
  if (patch.dueDate !== undefined) {
    dbPatch.due_date = patch.dueDate?.toISOString?.() ?? null;
  }
  if (patch.timeEstimate !== undefined) {
    dbPatch.time_estimate_minutes = legacyDateToMinutes(patch.timeEstimate);
  }
  if (patch.priority !== undefined) dbPatch.priority = priorityToDb(patch.priority);
  if (patch.details !== undefined) dbPatch.details = patch.details;

  const supabase = createClient();
  const { error } = await supabase
    .from("subtasks")
    .update(dbPatch)
    .eq("id", selectedSubTaskId);
  assertOk(error, "Could not update the subtask.");
}

export async function deleteExistingSubTask(selectedSubTaskId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("subtasks")
    .delete()
    .eq("id", selectedSubTaskId);
  assertOk(error, "Could not delete the subtask.");
}

/** Names shown in the task breadcrumbs, fetched with RLS-scoped queries. */
export async function getTaskBreadcrumbNames(
  workspaceId: string,
  spaceId: string,
  listId: string,
  taskId: string
): Promise<{ spaceName: string; listName: string; taskName: string }> {
  const result = { spaceName: "", listName: "", taskName: "" };
  if (!workspaceId || !spaceId || !listId || !taskId) return result;
  const supabase = createClient();

  const [spaceResult, listResult, taskResult] = await Promise.all([
    supabase
      .from("spaces")
      .select("name")
      .eq("id", spaceId)
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    supabase
      .from("lists")
      .select("name")
      .eq("id", listId)
      .eq("space_id", spaceId)
      .maybeSingle(),
    supabase
      .from("tasks")
      .select("task_name")
      .eq("id", taskId)
      .eq("list_id", listId)
      .maybeSingle(),
  ]);

  assertOk(spaceResult.error, "Could not load the space.");
  assertOk(listResult.error, "Could not load the list.");
  assertOk(taskResult.error, "Could not load the task.");

  result.spaceName = asString(spaceResult.data?.name);
  result.listName = asString(listResult.data?.name);
  result.taskName = asString(taskResult.data?.task_name);
  return result;
}

export interface WorkspaceSearchHit {
  id: string;
  kind: "space" | "list" | "task" | "subtask" | "comment" | "person";
  title: string;
  subtitle: string;
  href: string;
  spaceId?: string;
  listId?: string;
}

/** RLS-scoped workspace search across spaces, lists, and tasks. */
export async function searchWorkspaceContent(
  workspaceId: string,
  query: string,
  assigneeId = ""
): Promise<WorkspaceSearchHit[]> {
  if (!workspaceId) return [];
  const supabase = createClient();
  const q = query.trim().toLowerCase();

  const [spacesRes, listsRes, tasksRes] = await Promise.all([
    supabase
      .from("spaces")
      .select("id, name, description")
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    supabase
      .from("lists")
      .select("id, name, space_id, spaces!inner(id, name, workspace_id)")
      .eq("spaces.workspace_id", workspaceId)
      .is("archived_at", null)
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    supabase
      .from("tasks")
      .select(
        "id, custom_id, task_name, status, list_id, lists!tasks_list_id_fkey!inner(id, name, space_id, spaces!inner(id, name, workspace_id))"
      )
      .eq("lists.spaces.workspace_id", workspaceId)
      .is("archived_at", null)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(50),
  ]);

  assertOk(spacesRes.error, "Could not search spaces.");
  assertOk(listsRes.error, "Could not search lists.");
  assertOk(tasksRes.error, "Could not search tasks.");

  const hits: WorkspaceSearchHit[] = [];

  for (const row of rows<AnyRow>(tasksRes.data)) {
    const title = asString(row.task_name);
    const customId = asString(row.custom_id);
    if (
      q &&
      !title.toLowerCase().includes(q) &&
      !customId.toLowerCase().includes(q)
    ) {
      continue;
    }
    const lists = row.lists as unknown as AnyRow | AnyRow[] | null;
    const list = Array.isArray(lists) ? lists[0] : lists;
    const spaces = list?.spaces as unknown as AnyRow | AnyRow[] | null;
    const space = Array.isArray(spaces) ? spaces[0] : spaces;
    hits.push({
      id: asString(row.id),
      kind: "task",
      title: customId ? `${customId} · ${title}` : title,
      subtitle: `${asString(space?.name) || "Space"} / ${asString(list?.name) || "List"}`,
      href: `/t/${asString(row.id)}`,
      spaceId: asString(list?.space_id),
      listId: asString(row.list_id),
    });
  }

  for (const row of rows<AnyRow>(listsRes.data)) {
    const title = asString(row.name);
    if (q && !title.toLowerCase().includes(q)) continue;
    const spaces = row.spaces as unknown as AnyRow | AnyRow[] | null;
    const space = Array.isArray(spaces) ? spaces[0] : spaces;
    hits.push({
      id: asString(row.id),
      kind: "list",
      title,
      subtitle: asString(space?.name) || "Space",
      href: `/${workspaceId}/l/${asString(row.id)}`,
      spaceId: asString(row.space_id),
      listId: asString(row.id),
    });
  }

  for (const row of rows<AnyRow>(spacesRes.data)) {
    const title = asString(row.name);
    if (q && !title.toLowerCase().includes(q)) continue;
    hits.push({
      id: asString(row.id),
      kind: "space",
      title,
      subtitle: "Space",
      href: `/${workspaceId}/o/${asString(row.id)}`,
      spaceId: asString(row.id),
    });
  }

  let subtaskRows: AnyRow[] = [];
  if (q.length >= 2) {
    const [subtasksRes, commentsRes, peopleRes] = await Promise.all([
      supabase.from("subtasks").select("id, name, task_id").ilike("name", `%${q}%`).limit(8),
      supabase.from("comments").select("id, body_text, task_id").ilike("body_text", `%${q}%`).is("deleted_at", null).limit(8),
      supabase.rpc("list_workspace_profiles", { p_workspace_id: workspaceId }),
    ]);
    subtaskRows = rows<AnyRow>(subtasksRes.data);
    for (const row of subtaskRows) {
      hits.push({
        id: asString(row.id),
        kind: "subtask",
        title: asString(row.name),
        subtitle: "Subtask",
        href: `/t/${asString(row.task_id)}`,
      });
    }
    for (const row of rows<AnyRow>(commentsRes.data)) {
      hits.push({
        id: asString(row.id),
        kind: "comment",
        title: asString(row.body_text).slice(0, 140),
        subtitle: "Comment",
        href: `/t/${asString(row.task_id)}#comment-${asString(row.id)}`,
      });
    }
    for (const row of rows<AnyRow>(peopleRes.data)) {
      const name = asString(row.full_name || row.email);
      if (!name.toLowerCase().includes(q)) continue;
      hits.push({
        id: asString(row.id),
        kind: "person",
        title: name,
        subtitle: "Person",
        href: `/${workspaceId}/setting/users`,
      });
    }
  }

  let visible = hits;
  if (assigneeId) {
    const assigned = await supabase.from("task_assignees").select("task_id").eq("user_id", assigneeId);
    const allowed = new Set((assigned.data ?? []).map((row) => String(row.task_id)));
    visible = hits.filter((hit) => {
      if (hit.kind === "task") return allowed.has(hit.id);
      if (hit.kind === "subtask") {
        const parent = subtaskRows.find((row) => String(row.id) === hit.id);
        return parent ? allowed.has(String((parent as AnyRow).task_id)) : false;
      }
      return true;
    });
  }

  return visible.slice(0, 30);
}

/** Resolves a list's metadata and parent space within a workspace using RLS. */
export async function getListDetailsInWorkspace(
  workspaceId: string,
  listId: string
): Promise<{ listId: string; listName: string; spaceId: string; spaceName: string } | null> {
  if (!workspaceId || !listId) return null;
  const supabase = createClient();
  const { data, error } = await supabase
    .from("lists")
    .select("id, name, space_id, spaces!inner(id, name, workspace_id)")
    .eq("id", listId)
    .eq("spaces.workspace_id", workspaceId)
    .maybeSingle();
  assertOk(error, "Could not load list details.");
  if (!data) return null;
  const spaces = data.spaces as unknown as AnyRow | AnyRow[] | null;
  const space = Array.isArray(spaces) ? spaces[0] : spaces;
  return {
    listId: asString(data.id),
    listName: asString(data.name) || "List",
    spaceId: asString(data.space_id),
    spaceName: asString(space?.name) || "Space",
  };
}

/* -------------------------------------------------------------------------- */
/* Task assignees (legacy helper names)                                       */
/* -------------------------------------------------------------------------- */

export async function assignUserToTask(
  _userId: string,
  spaceId: string,
  listId: string,
  taskId: string
) {
  const currentUserId = await requireCurrentUserId();
  if (spaceId) {
    const actual = await workspaceIdForSpace(spaceId);
    if (!actual) throw new Error("The selected space is not accessible.");
  }
  if (listId) await validateTaskLocation("", spaceId, listId);

  const supabase = createClient();
  const { data, error } = await supabase
    .from("task_assignees")
    .upsert({ task_id: taskId, user_id: currentUserId }, { onConflict: "task_id,user_id" })
    .select("task_id, user_id")
    .single();
  assertOk(error, "Could not assign the user to the task.");
  return data as AnyRow;
}

export async function unassignCurrentUserFromTask(_userId: string, taskId: string) {
  const currentUserId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase
    .from("task_assignees")
    .delete()
    .eq("task_id", taskId)
    .eq("user_id", currentUserId);
  assertOk(error, "Could not unassign the user from the task.");
}

export async function getTaskAssigneeAssociations(userId?: string) {
  const currentUserId = await requireCurrentUserId();
  if (userId && userId !== currentUserId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("task_assignees")
    .select(
      "task_id, user_id, tasks!inner(list_id, lists!tasks_list_id_fkey!inner(space_id, spaces!inner(workspace_id)))"
    )
    .eq("user_id", currentUserId);
  assertOk(error, "Could not load assigned tasks.");
  return rows<AnyRow>(data).map((row) => {
    const tasks = row.tasks as unknown as AnyRow | AnyRow[] | null;
    const task = Array.isArray(tasks) ? tasks[0] : tasks;
    const lists = task?.lists as unknown as AnyRow | AnyRow[] | null;
    const list = Array.isArray(lists) ? lists[0] : lists;
    const spaces = list?.spaces as unknown as AnyRow | AnyRow[] | null;
    const space = Array.isArray(spaces) ? spaces[0] : spaces;
    return {
      taskId: String(row.task_id),
      spaceId: String(list?.space_id ?? ""),
      listId: String(task?.list_id ?? ""),
      workspaceId: String(space?.workspace_id ?? ""),
    };
  });
}

export { friendlyErrorMessage };
