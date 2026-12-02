import { createClient } from "@/lib/supabase/client";
import { requireCurrentUserId } from "@/lib/supabase/auth";

type AnyRow = Record<string, unknown>;

function assertOk(error: { message?: string } | null, fallback: string) {
  if (error) throw new Error(error.message || fallback);
}

export type Reminder = {
  id: string;
  title: string;
  remindAt: string;
  recurrence: string;
  completedAt: string | null;
  snoozedUntil: string | null;
  assigneeId: string | null;
  creatorId: string;
};

export async function listReminders(workspaceId: string): Promise<Reminder[]> {
  if (!workspaceId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("reminders")
    .select("id, title, remind_at, recurrence, completed_at, snoozed_until, assignee_id, creator_id")
    .eq("workspace_id", workspaceId)
    .order("remind_at", { ascending: true });
  assertOk(error, "Could not load reminders.");
  return (data ?? []).map((row) => {
    const item = row as AnyRow;
    return {
      id: String(item.id),
      title: String(item.title),
      remindAt: String(item.remind_at),
      recurrence: String(item.recurrence),
      completedAt: item.completed_at ? String(item.completed_at) : null,
      snoozedUntil: item.snoozed_until ? String(item.snoozed_until) : null,
      assigneeId: item.assignee_id ? String(item.assignee_id) : null,
      creatorId: String(item.creator_id),
    };
  });
}

export async function createReminder(input: {
  workspaceId: string;
  title: string;
  remindAt: string;
  recurrence?: string;
  assigneeId?: string | null;
}) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("reminders").insert({
    workspace_id: input.workspaceId,
    creator_id: userId,
    assignee_id: input.assigneeId || null,
    title: input.title.trim(),
    remind_at: input.remindAt,
    recurrence: input.recurrence || "none",
  });
  assertOk(error, "Could not create the reminder.");
}

export async function updateReminder(
  id: string,
  patch: { title?: string; remindAt?: string; completedAt?: string | null; snoozedUntil?: string | null; recurrence?: string }
) {
  const db: AnyRow = {};
  if (patch.title !== undefined) db.title = patch.title.trim();
  if (patch.remindAt !== undefined) db.remind_at = patch.remindAt;
  if (patch.completedAt !== undefined) db.completed_at = patch.completedAt;
  if (patch.snoozedUntil !== undefined) db.snoozed_until = patch.snoozedUntil;
  if (patch.recurrence !== undefined) db.recurrence = patch.recurrence;
  const supabase = createClient();
  const { error } = await supabase.from("reminders").update(db).eq("id", id);
  assertOk(error, "Could not update the reminder.");
}

export async function listPersonalPriorities(workspaceId: string) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("personal_priorities")
    .select("task_id, position, tasks(task_name)")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .order("position", { ascending: true });
  assertOk(error, "Could not load personal priorities.");
  return (data ?? []).map((row) => {
    const task = row.tasks as { task_name?: string } | { task_name?: string }[] | null;
    const name = Array.isArray(task) ? task[0]?.task_name : task?.task_name;
    return { taskId: String(row.task_id), position: Number(row.position), taskName: name || "Task" };
  });
}

export async function savePersonalPriorityOrder(workspaceId: string, taskIds: string[]) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("personal_priorities").upsert(
    taskIds.map((task_id, position) => ({ workspace_id: workspaceId, user_id: userId, task_id, position })),
    { onConflict: "user_id,task_id" }
  );
  assertOk(error, "Could not save personal priorities.");
}

export async function ensurePersonalList(workspaceId: string) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data: settings } = await supabase
    .from("user_workspace_settings")
    .select("personal_list_id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (settings?.personal_list_id) return String(settings.personal_list_id);
  const { data: space } = await supabase.from("spaces").select("id").eq("workspace_id", workspaceId).limit(1).maybeSingle();
  if (!space?.id) throw new Error("No space is available for a personal list.");
  const { error } = await supabase
    .from("lists")
    .insert({ space_id: space.id, name: "Personal List", is_private: true });
  assertOk(error, "Could not create the personal list.");
  const { data: list, error: readError } = await supabase
    .from("lists")
    .select("id")
    .eq("space_id", space.id)
    .eq("name", "Personal List")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  assertOk(readError, "Could not create the personal list.");
  if (!list?.id) throw new Error("Could not create the personal list.");
  await supabase.from("user_workspace_settings").upsert({
    workspace_id: workspaceId,
    user_id: userId,
    personal_list_id: list.id,
  });
  return String(list.id);
}

export async function loadFocusMode(workspaceId: string) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data } = await supabase
    .from("user_workspace_settings")
    .select("focus_mode")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data?.focus_mode);
}

export async function saveFocusMode(workspaceId: string, focusMode: boolean) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("user_workspace_settings").upsert({
    workspace_id: workspaceId,
    user_id: userId,
    focus_mode: focusMode,
  });
  assertOk(error, "Could not save focus mode.");
}

export async function muteInboxTask(workspaceId: string, taskId: string) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("inbox_mutes").insert({
    workspace_id: workspaceId,
    user_id: userId,
    task_id: taskId,
  });
  assertOk(error, "Could not mute the task.");
}

export async function deleteReminder(id: string) {
  const supabase = createClient();
  const { error } = await supabase.from("reminders").delete().eq("id", id);
  assertOk(error, "Could not delete the reminder.");
}

export const HOME_CARDS = [
  "recents",
  "my-work",
  "assigned",
  "favorites",
  "priorities",
  "personal-list",
  "assigned-comments",
  "agenda",
  "reminders",
] as const;

export type HomeCardKey = (typeof HOME_CARDS)[number];

export async function listHomeCardOrder(workspaceId: string): Promise<HomeCardKey[]> {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("home_card_orders")
    .select("card_key, position")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .order("position", { ascending: true });
  assertOk(error, "Could not load the home layout.");
  const saved = (data ?? []).map((row) => String(row.card_key) as HomeCardKey);
  return [...saved, ...HOME_CARDS.filter((key) => !saved.includes(key))];
}

export async function saveHomeCardOrder(workspaceId: string, keys: HomeCardKey[]) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("home_card_orders").upsert(
    keys.map((card_key, position) => ({
      workspace_id: workspaceId,
      user_id: userId,
      card_key,
      position,
    })),
    { onConflict: "workspace_id,user_id,card_key" }
  );
  assertOk(error, "Could not save the home layout.");
}

export async function listRecentSearches(workspaceId: string): Promise<string[]> {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("recent_searches")
    .select("query")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .order("searched_at", { ascending: false })
    .limit(8);
  assertOk(error, "Could not load recent searches.");
  return (data ?? []).map((row) => String(row.query));
}

export async function rememberSearch(workspaceId: string, query: string) {
  const trimmed = query.trim();
  if (!workspaceId || trimmed.length < 2) return;
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("recent_searches").insert({
    workspace_id: workspaceId,
    user_id: userId,
    query: trimmed.slice(0, 120),
  });
  assertOk(error, "Could not save the search.");
}

export async function issueViewShare(viewId: string) {
  const token = crypto.randomUUID().replace(/-/g, "");
  const supabase = createClient();
  const { error } = await supabase
    .from("saved_views")
    .update({ share_token: token, share_revoked: false })
    .eq("id", viewId);
  assertOk(error, "Could not create the share link.");
  return token;
}

export async function revokeViewShare(viewId: string) {
  const supabase = createClient();
  const { error } = await supabase.from("saved_views").update({ share_revoked: true }).eq("id", viewId);
  assertOk(error, "Could not revoke the share link.");
}
