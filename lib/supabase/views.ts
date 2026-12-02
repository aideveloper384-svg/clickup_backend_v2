import { TaskStatus } from "@/app/(dashboard)/[id]/home/types";
import { Task } from "@/app/server-actions/types";
import { createClient } from "@/lib/supabase/client";
import { requireCurrentUserId } from "@/lib/supabase/auth";
import { updateTaskExtendedFields } from "@/lib/supabase/taskLifecycle";
import {
  GroupBy,
  SortDirection,
  SortField,
  ViewFilter,
  ViewType,
} from "@/lib/views/viewState";

type AnyRow = Record<string, unknown>;

function assertOk(error: { message?: string } | null, fallback: string) {
  if (error) throw new Error(error.message || fallback);
}

export type SavedViewRecord = {
  id: string;
  workspaceId: string;
  listId: string;
  name: string;
  viewType: ViewType;
  filter: ViewFilter;
  sortField: SortField;
  sortDirection: SortDirection;
  groupBy: GroupBy;
  isPinned: boolean;
  isFavorite: boolean;
  position: number;
  visibility: "private" | "default" | "protected" | "required";
  icon: string;
  createdBy: string;
  config: Record<string, unknown>;
};

function asFilter(value: unknown): ViewFilter {
  const row = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    status: typeof row.status === "string" ? row.status : "",
    priority: typeof row.priority === "string" ? row.priority : "",
    search: typeof row.search === "string" ? row.search : "",
    logic: row.logic === "or" ? "or" : "and",
    rules: Array.isArray(row.rules) ? (row.rules as ViewFilter["rules"]) : [],
    me: Boolean(row.me),
    hideClosed: Boolean(row.hideClosed),
    assigneeId: typeof row.assigneeId === "string" ? row.assigneeId : "",
  };
}

function mapView(row: AnyRow): SavedViewRecord {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    listId: String(row.list_id),
    name: String(row.name),
    viewType: String(row.view_type) as ViewType,
    filter: asFilter(row.filters),
    sortField: String(row.sort_field) as SortField,
    sortDirection: String(row.sort_direction) as SortDirection,
    groupBy: String(row.group_by) as GroupBy,
    isPinned: Boolean(row.is_pinned),
    isFavorite: Boolean(row.is_favorite),
    position: Number(row.position ?? 0),
    visibility: (["private", "default", "protected", "required"].includes(String(row.visibility))
      ? String(row.visibility)
      : "default") as SavedViewRecord["visibility"],
    icon: String(row.icon || "list"),
    createdBy: String(row.created_by || ""),
    config: row.config && typeof row.config === "object" ? (row.config as Record<string, unknown>) : {},
  };
}

export async function listSavedViews(listId: string): Promise<SavedViewRecord[]> {
  if (!listId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("saved_views")
    .select("*")
    .eq("list_id", listId)
    .order("is_pinned", { ascending: false })
    .order("position", { ascending: true });
  assertOk(error, "Could not load saved views.");
  return (data ?? []).map((row) => mapView(row as AnyRow));
}

export async function createSavedView(input: {
  workspaceId: string;
  listId: string;
  name: string;
  viewType: ViewType;
  filter: ViewFilter;
  sortField: SortField;
  sortDirection: SortDirection;
  groupBy: GroupBy;
  isPinned?: boolean;
}) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data: last } = await supabase
    .from("saved_views")
    .select("position")
    .eq("list_id", input.listId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await supabase
    .from("saved_views")
    .insert({
      workspace_id: input.workspaceId,
      list_id: input.listId,
      name: input.name.trim(),
      view_type: input.viewType,
      filters: input.filter,
      sort_field: input.sortField,
      sort_direction: input.sortDirection,
      group_by: input.groupBy,
      is_pinned: Boolean(input.isPinned),
      position: Number(last?.position ?? 0) + 1,
      icon: "check",
      visibility: "default",
      created_by: userId,
    })
    .select("*")
    .single();
  assertOk(error, "Could not save the view.");
  return mapView(data as AnyRow);
}

export async function deleteSavedView(viewId: string) {
  const supabase = createClient();
  const { error } = await supabase.from("saved_views").delete().eq("id", viewId);
  assertOk(error, "Could not delete the saved view.");
}

export async function duplicateSavedView(viewId: string) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase.from("saved_views").select("*").eq("id", viewId).single();
  assertOk(error, "Could not duplicate the view.");
  const row = data as AnyRow;
  const { error: insertError } = await supabase.from("saved_views").insert({
    workspace_id: row.workspace_id,
    list_id: row.list_id,
    name: `${String(row.name)} copy`.slice(0, 80),
    view_type: row.view_type,
    filters: row.filters,
    sort_field: row.sort_field,
    sort_direction: row.sort_direction,
    group_by: row.group_by,
    is_pinned: false,
    is_favorite: false,
    visibility: row.visibility ?? "default",
    icon: row.icon && row.icon !== "list" ? row.icon : "check",
    config: row.config ?? {},
    position: Number(row.position ?? 0) + 1,
    created_by: userId,
  });
  assertOk(insertError, "Could not duplicate the view.");
}

export async function reorderSavedViews(ids: string[]) {
  await Promise.all(ids.map((id, position) => patchSavedView(id, { position })));
}

export async function patchSavedView(viewId: string, patch: AnyRow) {
  const supabase = createClient();
  const { error } = await supabase.from("saved_views").update(patch).eq("id", viewId);
  assertOk(error, "Could not update the saved view.");
}

export async function setTaskBaseline(taskId: string, start: Date | null, due: Date | null) {
  const supabase = createClient();
  const { error } = await supabase
    .from("tasks")
    .update({
      baseline_start: start ? start.toISOString() : null,
      baseline_due: due ? due.toISOString() : null,
    })
    .eq("id", taskId);
  assertOk(error, "Could not set the baseline.");
}

export async function persistTaskPlacement(
  taskId: string,
  patch: {
    taskName?: string;
    status?: TaskStatus;
    dueDate?: Date | null;
    startDate?: Date | null;
    position?: number;
  }
) {
  const { position, ...rest } = patch;
  if (
    rest.taskName !== undefined ||
    rest.status !== undefined ||
    rest.dueDate !== undefined ||
    rest.startDate !== undefined
  ) {
    await updateTaskExtendedFields(taskId, rest);
  }
  if (position !== undefined) {
    const supabase = createClient();
    const { error } = await supabase.from("tasks").update({ position }).eq("id", taskId);
    assertOk(error, "Could not save task order.");
  }
}

export async function listViewDependencies(taskIds: string[]) {
  if (taskIds.length === 0) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("task_dependencies")
    .select("id, source_task_id, target_task_id, relation_type")
    .in("source_task_id", taskIds);
  assertOk(error, "Could not load dependency arrows.");
  return (data ?? []).map((row) => ({
    id: String(row.id),
    sourceTaskId: String(row.source_task_id),
    targetTaskId: row.target_task_id ? String(row.target_task_id) : null,
    relationType: String(row.relation_type),
  }));
}

export function taskDue(task: Task): Date | null {
  return task.dueDate instanceof Date ? task.dueDate : null;
}

export function taskStart(task: Task): Date | null {
  return task.startDate instanceof Date ? task.startDate : null;
}
