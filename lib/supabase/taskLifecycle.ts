import { createClient } from "./client";
import { requireCurrentUserId } from "./auth";
import { listWorkspaceProfiles } from "./data";
import {
  mapChecklist,
  mapChecklistItem,
  mapChecklistTemplate,
  mapCustomStatus,
  mapSubtask,
  mapTag,
  mapTask,
  priorityToDb,
  statusGroupToDbStatus,
  statusToDb,
} from "./mappers";
import type {
  Checklist,
  ChecklistTemplate,
  CustomStatus,
  StatusGroup,
  SubtaskNode,
  Tag,
  Task,
  User,
} from "@/app/server-actions/types";
import { TaskPriority, TaskStatus } from "@/app/(dashboard)/[id]/home/types";

type AnyRow = Record<string, unknown>;

function rows<T = AnyRow>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function assertOk(error: { message?: string } | null, fallback: string) {
  if (error) throw new Error(error.message || fallback);
}

/* -------------------------------------------------------------------------- */
/* Custom Statuses & Status Groups (Open / Active / Done / Closed)            */
/* -------------------------------------------------------------------------- */

export const DEFAULT_STATUS_OPTIONS: Array<{
  name: string;
  statusGroup: StatusGroup;
  color: string;
}> = [
  { name: "To do", statusGroup: "open", color: "#656f7d" },
  { name: "In Progress", statusGroup: "active", color: "#2563eb" },
  { name: "In Review", statusGroup: "active", color: "#8b5cf6" },
  { name: "Completed", statusGroup: "done", color: "#15803d" },
  { name: "Closed", statusGroup: "closed", color: "#374151" },
];

export async function getCustomStatuses(
  workspaceId: string,
  listId?: string
): Promise<CustomStatus[]> {
  if (!workspaceId) return [];
  const supabase = createClient();
  let query = supabase
    .from("custom_statuses")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  if (listId) {
    query = query.or(`list_id.is.null,list_id.eq.${listId}`);
  }

  const { data, error } = await query;
  assertOk(error, "Could not load statuses.");
  return rows(data).map(mapCustomStatus);
}

export async function createCustomStatus(input: {
  workspaceId: string;
  listId?: string | null;
  name: string;
  statusGroup: StatusGroup;
  color: string;
  position?: number;
}): Promise<CustomStatus> {
  await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("custom_statuses")
    .insert({
      workspace_id: input.workspaceId,
      list_id: input.listId ?? null,
      name: input.name.trim(),
      status_group: input.statusGroup,
      color: input.color || "#656f7d",
      position: input.position ?? 0,
    })
    .select("*")
    .single();
  assertOk(error, "Could not create custom status.");
  return mapCustomStatus(data as AnyRow);
}

export async function deleteCustomStatus(statusId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("custom_statuses")
    .delete()
    .eq("id", statusId);
  assertOk(error, "Could not delete custom status.");
}

/* -------------------------------------------------------------------------- */
/* Tags & Task Tags (Tag Manager)                                             */
/* -------------------------------------------------------------------------- */

export async function getWorkspaceTags(workspaceId: string): Promise<Tag[]> {
  if (!workspaceId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("tags")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("name", { ascending: true });
  assertOk(error, "Could not load tags.");
  return rows(data).map(mapTag);
}

export async function createWorkspaceTag(
  workspaceId: string,
  name: string,
  color = "#6366f1"
): Promise<Tag> {
  await requireCurrentUserId();
  const supabase = createClient();
  const trimmed = name.trim();
  const { data: existing } = await supabase
    .from("tags")
    .select("*")
    .eq("workspace_id", workspaceId)
    .ilike("name", trimmed)
    .maybeSingle();
  if (existing) return mapTag(existing as AnyRow);

  const { data, error } = await supabase
    .from("tags")
    .insert({ workspace_id: workspaceId, name: trimmed, color })
    .select("*")
    .single();
  assertOk(error, "Could not create tag.");
  return mapTag(data as AnyRow);
}

export async function updateWorkspaceTag(
  tagId: string,
  patch: { name?: string; color?: string }
): Promise<Tag> {
  const dbPatch: AnyRow = {};
  if (patch.name !== undefined) dbPatch.name = patch.name.trim();
  if (patch.color !== undefined) dbPatch.color = patch.color;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("tags")
    .update(dbPatch)
    .eq("id", tagId)
    .select("*")
    .single();
  assertOk(error, "Could not update tag.");
  return mapTag(data as AnyRow);
}

export async function deleteWorkspaceTag(tagId: string) {
  const supabase = createClient();
  const { error } = await supabase.from("tags").delete().eq("id", tagId);
  assertOk(error, "Could not delete tag.");
}

export async function getTagsForTask(taskId: string): Promise<Tag[]> {
  if (!taskId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("task_tags")
    .select("tag_id, tags!inner(id, workspace_id, name, color)")
    .eq("task_id", taskId);
  assertOk(error, "Could not load task tags.");
  return rows<AnyRow>(data).map((row) => {
    const tagRow = Array.isArray(row.tags) ? row.tags[0] : row.tags;
    return mapTag((tagRow ?? {}) as AnyRow);
  });
}

export async function addTagToTask(taskId: string, tagId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("task_tags")
    .upsert({ task_id: taskId, tag_id: tagId }, { onConflict: "task_id,tag_id" });
  assertOk(error, "Could not add tag to task.");
}

export async function removeTagFromTask(taskId: string, tagId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("task_tags")
    .delete()
    .eq("task_id", taskId)
    .eq("tag_id", tagId);
  assertOk(error, "Could not remove tag from task.");
}

/* -------------------------------------------------------------------------- */
/* Watchers / Followers                                                       */
/* -------------------------------------------------------------------------- */

export async function getTaskWatchers(
  taskId: string,
  workspaceId: string
): Promise<User[]> {
  if (!taskId || !workspaceId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("task_watchers")
    .select("user_id")
    .eq("task_id", taskId);
  assertOk(error, "Could not load task watchers.");

  const profiles = await listWorkspaceProfiles(workspaceId);
  const byId = new Map(profiles.map((p) => [p.id, p]));
  return rows<AnyRow>(data)
    .map((r) => byId.get(String(r.user_id)))
    .filter((u): u is User => Boolean(u));
}

export async function toggleTaskWatcher(
  taskId: string,
  userId: string,
  watch: boolean
) {
  const supabase = createClient();
  if (watch) {
    const { error } = await supabase
      .from("task_watchers")
      .upsert({ task_id: taskId, user_id: userId }, { onConflict: "task_id,user_id" });
    assertOk(error, "Could not add watcher.");
  } else {
    const { error } = await supabase
      .from("task_watchers")
      .delete()
      .eq("task_id", taskId)
      .eq("user_id", userId);
    assertOk(error, "Could not remove watcher.");
  }
}

/* -------------------------------------------------------------------------- */
/* Checklists, Checklist Items & Checklist Templates                          */
/* -------------------------------------------------------------------------- */

export async function getTaskChecklists(taskId: string): Promise<Checklist[]> {
  if (!taskId) return [];
  const supabase = createClient();
  const { data: lists, error } = await supabase
    .from("checklists")
    .select("*")
    .eq("task_id", taskId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load checklists.");

  const checklistIds = rows<AnyRow>(lists).map((c) => String(c.id));
  const itemsByChecklist = new Map<string, ReturnType<typeof mapChecklistItem>[]>();
  if (checklistIds.length > 0) {
    const { data: items, error: itemErr } = await supabase
      .from("checklist_items")
      .select("*")
      .in("checklist_id", checklistIds)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });
    assertOk(itemErr, "Could not load checklist items.");
    for (const item of rows<AnyRow>(items)) {
      const cid = String(item.checklist_id);
      const arr = itemsByChecklist.get(cid) ?? [];
      arr.push(mapChecklistItem(item));
      itemsByChecklist.set(cid, arr);
    }
  }

  return rows<AnyRow>(lists).map((c) =>
    mapChecklist(c, itemsByChecklist.get(String(c.id)) ?? [])
  );
}

export async function createChecklist(
  taskId: string,
  name = "Checklist"
): Promise<Checklist> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("checklists")
    .insert({ task_id: taskId, name: name.trim() || "Checklist" })
    .select("*")
    .single();
  assertOk(error, "Could not create checklist.");
  return mapChecklist(data as AnyRow, []);
}

export async function deleteChecklist(checklistId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("checklists")
    .delete()
    .eq("id", checklistId);
  assertOk(error, "Could not delete checklist.");
}

export async function addChecklistItem(
  checklistId: string,
  content: string,
  assigneeId?: string | null
) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("checklist_items")
    .insert({
      checklist_id: checklistId,
      content: content.trim(),
      assignee_id: assigneeId ?? null,
    })
    .select("*")
    .single();
  assertOk(error, "Could not add checklist item.");
  return mapChecklistItem(data as AnyRow);
}

export async function toggleChecklistItem(itemId: string, isResolved: boolean) {
  const supabase = createClient();
  const { error } = await supabase
    .from("checklist_items")
    .update({ is_resolved: isResolved })
    .eq("id", itemId);
  assertOk(error, "Could not update checklist item.");
}

export async function deleteChecklistItem(itemId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("checklist_items")
    .delete()
    .eq("id", itemId);
  assertOk(error, "Could not delete checklist item.");
}

export async function getChecklistTemplates(
  workspaceId: string
): Promise<ChecklistTemplate[]> {
  if (!workspaceId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("checklist_templates")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load checklist templates.");
  return rows(data).map(mapChecklistTemplate);
}

export async function saveChecklistTemplate(
  workspaceId: string,
  name: string,
  items: string[]
): Promise<ChecklistTemplate> {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const cleanItems = items.map((s) => s.trim()).filter(Boolean);
  const { data, error } = await supabase
    .from("checklist_templates")
    .insert({
      workspace_id: workspaceId,
      name: name.trim(),
      items: cleanItems,
      created_by: userId,
    })
    .select("*")
    .single();
  assertOk(error, "Could not save checklist template.");
  return mapChecklistTemplate(data as AnyRow);
}

export async function applyChecklistTemplate(
  taskId: string,
  templateId: string
): Promise<Checklist> {
  const supabase = createClient();
  const { data: tpl, error: tplErr } = await supabase
    .from("checklist_templates")
    .select("*")
    .eq("id", templateId)
    .single();
  assertOk(tplErr, "Checklist template not found.");

  const mapped = mapChecklistTemplate(tpl as AnyRow);
  const checklist = await createChecklist(taskId, mapped.name);
  for (let i = 0; i < mapped.items.length; i += 1) {
    await addChecklistItem(checklist.id, mapped.items[i]);
  }
  return (await getTaskChecklists(taskId)).find((c) => c.id === checklist.id) ?? checklist;
}

export async function deleteChecklistTemplate(templateId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("checklist_templates")
    .delete()
    .eq("id", templateId);
  assertOk(error, "Could not delete checklist template.");
}

/* -------------------------------------------------------------------------- */
/* Nested Subtasks & Time Estimate Rollups                                    */
/* -------------------------------------------------------------------------- */

export async function getNestedSubtasks(taskId: string): Promise<SubtaskNode[]> {
  if (!taskId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("subtasks")
    .select("*")
    .eq("task_id", taskId)
    .is("deleted_at", null)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load subtasks.");
  return rows(data).map(mapSubtask);
}

export async function createNestedSubtask(input: {
  taskId: string;
  parentSubtaskId?: string | null;
  name: string;
  status?: string;
  priority?: string;
  timeEstimateMinutes?: number | null;
  durationMinutes?: number | null;
  startDate?: Date | null;
  dueDate?: Date | null;
}): Promise<SubtaskNode> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("subtasks")
    .insert({
      task_id: input.taskId,
      parent_subtask_id: input.parentSubtaskId ?? null,
      name: input.name.trim(),
      status: statusToDb(input.status ?? TaskStatus.todo),
      priority: priorityToDb(input.priority ?? TaskPriority.none),
      time_estimate_minutes: input.timeEstimateMinutes ?? null,
      duration_minutes: input.durationMinutes ?? null,
      start_date: input.startDate?.toISOString() ?? null,
      due_date: input.dueDate?.toISOString() ?? null,
    })
    .select("*")
    .single();
  assertOk(error, "Could not create subtask.");
  return mapSubtask(data as AnyRow);
}

export async function updateNestedSubtask(
  subtaskId: string,
  patch: {
    name?: string;
    status?: string;
    priority?: string;
    timeEstimateMinutes?: number | null;
    durationMinutes?: number | null;
    startDate?: Date | null;
    dueDate?: Date | null;
  }
) {
  const dbPatch: AnyRow = {};
  if (patch.name !== undefined) dbPatch.name = patch.name.trim();
  if (patch.status !== undefined) dbPatch.status = statusToDb(patch.status);
  if (patch.priority !== undefined) dbPatch.priority = priorityToDb(patch.priority);
  if (patch.timeEstimateMinutes !== undefined)
    dbPatch.time_estimate_minutes = patch.timeEstimateMinutes;
  if (patch.durationMinutes !== undefined)
    dbPatch.duration_minutes = patch.durationMinutes;
  if (patch.startDate !== undefined)
    dbPatch.start_date = patch.startDate ? patch.startDate.toISOString() : null;
  if (patch.dueDate !== undefined)
    dbPatch.due_date = patch.dueDate ? patch.dueDate.toISOString() : null;

  const supabase = createClient();
  const { error } = await supabase
    .from("subtasks")
    .update(dbPatch)
    .eq("id", subtaskId);
  assertOk(error, "Could not update subtask.");
}

export async function deleteNestedSubtask(subtaskId: string) {
  const supabase = createClient();
  const { error } = await supabase.from("subtasks").delete().eq("id", subtaskId);
  assertOk(error, "Could not delete subtask.");
}

export function computeTimeEstimateRollup(
  taskEstimateMinutes: number | null | undefined,
  subtasks: SubtaskNode[]
): { ownMinutes: number; subtaskMinutes: number; totalMinutes: number } {
  const ownMinutes = Math.max(0, taskEstimateMinutes ?? 0);
  const subtaskMinutes = subtasks.reduce(
    (sum, item) => sum + Math.max(0, item.timeEstimateMinutes ?? 0),
    0
  );
  return {
    ownMinutes,
    subtaskMinutes,
    totalMinutes: ownMinutes + subtaskMinutes,
  };
}

/* -------------------------------------------------------------------------- */
/* Tasks in Multiple Lists (TIML), Duplicate, Move, Copy, Merge, Archive      */
/* -------------------------------------------------------------------------- */

export async function getTaskLinkedListIds(taskId: string): Promise<string[]> {
  if (!taskId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("task_lists")
    .select("list_id, is_primary")
    .eq("task_id", taskId)
    .order("is_primary", { ascending: false });
  assertOk(error, "Could not load task lists.");
  return rows<AnyRow>(data).map((r) => String(r.list_id));
}

export async function linkTaskToList(taskId: string, targetListId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("task_lists")
    .upsert(
      { task_id: taskId, list_id: targetListId, is_primary: false },
      { onConflict: "task_id,list_id" }
    );
  assertOk(error, "Could not add task to list.");
}

export async function unlinkTaskFromList(taskId: string, targetListId: string) {
  const supabase = createClient();
  const { data: task } = await supabase
    .from("tasks")
    .select("list_id")
    .eq("id", taskId)
    .single();
  if (task && String(task.list_id) === targetListId) {
    throw new Error("Cannot unlink a task from its home list; move it first.");
  }
  const { error } = await supabase
    .from("task_lists")
    .delete()
    .eq("task_id", taskId)
    .eq("list_id", targetListId);
  assertOk(error, "Could not unlink task from list.");
}

export async function duplicateTask(
  taskId: string,
  targetListId?: string
): Promise<Task> {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data: src, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", taskId)
    .single();
  assertOk(error, "Task not found.");
  const row = src as AnyRow;

  const { data: inserted, error: insErr } = await supabase
    .from("tasks")
    .insert({
      list_id: targetListId || row.list_id,
      creator_id: userId,
      task_name: `${String(row.task_name)} (Copy)`,
      details: row.details ?? "",
      status: row.status ?? "todo",
      status_id: row.status_id ?? null,
      status_group: row.status_group ?? "open",
      status_label: row.status_label ?? "To do",
      priority: row.priority ?? "",
      start_date: row.start_date ?? null,
      due_date: row.due_date ?? null,
      time_estimate_minutes: row.time_estimate_minutes ?? null,
      duration_minutes: row.duration_minutes ?? null,
      is_private: Boolean(row.is_private),
      recurrence_rule: row.recurrence_rule ?? null,
      recurrence_next_at: row.recurrence_next_at ?? null,
    })
    .select("*")
    .single();
  assertOk(insErr, "Could not duplicate task.");

  const newTaskId = String((inserted as AnyRow).id);
  const [assignees, subtasks, taskTags] = await Promise.all([
    supabase.from("task_assignees").select("user_id").eq("task_id", taskId),
    supabase.from("subtasks").select("*").eq("task_id", taskId).is("deleted_at", null),
    supabase.from("task_tags").select("tag_id").eq("task_id", taskId),
  ]);

  for (const a of rows<AnyRow>(assignees.data)) {
    await supabase
      .from("task_assignees")
      .insert({ task_id: newTaskId, user_id: a.user_id });
  }
  for (const st of rows<AnyRow>(subtasks.data)) {
    await supabase.from("subtasks").insert({
      task_id: newTaskId,
      name: st.name,
      status: st.status,
      priority: st.priority,
      details: st.details,
      due_date: st.due_date,
      start_date: st.start_date,
      time_estimate_minutes: st.time_estimate_minutes,
      duration_minutes: st.duration_minutes,
      position: st.position,
    });
  }
  for (const tg of rows<AnyRow>(taskTags.data)) {
    await supabase.from("task_tags").insert({ task_id: newTaskId, tag_id: tg.tag_id });
  }

  return mapTask(inserted as AnyRow);
}

export async function moveTask(taskId: string, targetListId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("tasks")
    .update({ list_id: targetListId })
    .eq("id", taskId);
  assertOk(error, "Could not move task.");
}

export async function mergeTasks(sourceTaskId: string, targetTaskId: string) {
  if (sourceTaskId === targetTaskId) {
    throw new Error("Cannot merge a task into itself.");
  }
  const supabase = createClient();
  const [srcRes, dstRes] = await Promise.all([
    supabase.from("tasks").select("*").eq("id", sourceTaskId).single(),
    supabase.from("tasks").select("*").eq("id", targetTaskId).single(),
  ]);
  assertOk(srcRes.error, "Source task not found.");
  assertOk(dstRes.error, "Target task not found.");

  const src = srcRes.data as AnyRow;
  const dst = dstRes.data as AnyRow;
  const mergedDetails = [dst.details, src.details]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean)
    .join("\n\n---\nMerged from " + String(src.custom_id || src.task_name) + ":\n");

  const { error: updDstErr } = await supabase
    .from("tasks")
    .update({ details: mergedDetails })
    .eq("id", targetTaskId);
  assertOk(updDstErr, "Could not update target task during merge.");

  await supabase
    .from("subtasks")
    .update({ task_id: targetTaskId })
    .eq("task_id", sourceTaskId);

  const { data: srcTags } = await supabase
    .from("task_tags")
    .select("tag_id")
    .eq("task_id", sourceTaskId);
  for (const tg of rows<AnyRow>(srcTags)) {
    await supabase
      .from("task_tags")
      .upsert({ task_id: targetTaskId, tag_id: tg.tag_id }, { onConflict: "task_id,tag_id" });
  }

  const { error: markErr } = await supabase
    .from("tasks")
    .update({
      merged_into_task_id: targetTaskId,
      archived_at: new Date().toISOString(),
    })
    .eq("id", sourceTaskId);
  assertOk(markErr, "Could not archive merged source task.");
}

export async function updateTaskExtendedFields(
  taskId: string,
  patch: {
    taskName?: string;
    details?: string;
    status?: TaskStatus;
    statusId?: string | null;
    statusGroup?: StatusGroup;
    statusLabel?: string;
    priority?: TaskPriority | "";
    startDate?: Date | null;
    dueDate?: Date | null;
    timeEstimateMinutes?: number | null;
    durationMinutes?: number | null;
    isPrivate?: boolean;
    recurrenceRule?: string;
    recurrenceNextAt?: Date | null;
  }
) {
  const dbPatch: AnyRow = {};
  if (patch.taskName !== undefined) dbPatch.task_name = patch.taskName.trim();
  if (patch.details !== undefined) dbPatch.details = patch.details;
  if (patch.status !== undefined) dbPatch.status = statusToDb(patch.status);
  if (patch.statusGroup !== undefined) {
    dbPatch.status_group = patch.statusGroup;
    if (patch.status === undefined) {
      dbPatch.status = statusGroupToDbStatus(patch.statusGroup);
    }
  }
  if (patch.statusId !== undefined) dbPatch.status_id = patch.statusId;
  if (patch.statusLabel !== undefined) dbPatch.status_label = patch.statusLabel;
  if (patch.priority !== undefined) dbPatch.priority = priorityToDb(patch.priority);
  if (patch.startDate !== undefined)
    dbPatch.start_date = patch.startDate ? patch.startDate.toISOString() : null;
  if (patch.dueDate !== undefined)
    dbPatch.due_date = patch.dueDate ? patch.dueDate.toISOString() : null;
  if (patch.timeEstimateMinutes !== undefined)
    dbPatch.time_estimate_minutes = patch.timeEstimateMinutes;
  if (patch.durationMinutes !== undefined)
    dbPatch.duration_minutes = patch.durationMinutes;
  if (patch.isPrivate !== undefined) dbPatch.is_private = patch.isPrivate;
  if (patch.recurrenceRule !== undefined)
    dbPatch.recurrence_rule = patch.recurrenceRule;
  if (patch.recurrenceNextAt !== undefined)
    dbPatch.recurrence_next_at = patch.recurrenceNextAt
      ? patch.recurrenceNextAt.toISOString()
      : null;

  const supabase = createClient();
  const { error } = await supabase
    .from("tasks")
    .update(dbPatch)
    .eq("id", taskId);
  assertOk(error, "Could not update task.");
}

export async function archiveTask(taskId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("tasks")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", taskId);
  assertOk(error, "Could not archive task.");
}

export async function softDeleteTask(taskId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("tasks")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", taskId);
  assertOk(error, "Could not move task to trash.");
}

export async function restoreTask(taskId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("tasks")
    .update({ archived_at: null, deleted_at: null })
    .eq("id", taskId);
  assertOk(error, "Could not restore task.");
}

/* -------------------------------------------------------------------------- */
/* Bulk Action Operations                                                     */
/* -------------------------------------------------------------------------- */

export async function bulkUpdateTasks(
  taskIds: string[],
  action: {
    statusGroup?: StatusGroup;
    statusLabel?: string;
    status?: TaskStatus;
    priority?: TaskPriority | "";
    dueDate?: Date | null;
    addAssigneeId?: string;
    moveToListId?: string;
    archive?: boolean;
    softDelete?: boolean;
    hardDelete?: boolean;
  }
) {
  if (taskIds.length === 0) return;
  const supabase = createClient();

  if (action.hardDelete) {
    const { error } = await supabase.from("tasks").delete().in("id", taskIds);
    assertOk(error, "Could not delete selected tasks.");
    return;
  }

  const dbPatch: AnyRow = {};
  if (action.status !== undefined) dbPatch.status = statusToDb(action.status);
  if (action.statusGroup !== undefined) {
    dbPatch.status_group = action.statusGroup;
    if (action.status === undefined) {
      dbPatch.status = statusGroupToDbStatus(action.statusGroup);
    }
  }
  if (action.statusLabel !== undefined) dbPatch.status_label = action.statusLabel;
  if (action.priority !== undefined) dbPatch.priority = priorityToDb(action.priority);
  if (action.dueDate !== undefined) {
    dbPatch.due_date = action.dueDate ? action.dueDate.toISOString() : null;
  }
  if (action.moveToListId !== undefined) dbPatch.list_id = action.moveToListId;
  if (action.archive) dbPatch.archived_at = new Date().toISOString();
  if (action.softDelete) dbPatch.deleted_at = new Date().toISOString();

  if (Object.keys(dbPatch).length > 0) {
    const { error } = await supabase.from("tasks").update(dbPatch).in("id", taskIds);
    assertOk(error, "Could not update selected tasks.");
  }

  if (action.addAssigneeId) {
    for (const tid of taskIds) {
      const { error } = await supabase
        .from("task_assignees")
        .upsert(
          { task_id: tid, user_id: action.addAssigneeId },
          { onConflict: "task_id,user_id" }
        );
      assertOk(error, "Could not assign user to selected tasks.");
    }
  }
}
