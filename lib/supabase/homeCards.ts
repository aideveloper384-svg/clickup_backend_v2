import { createClient } from "@/lib/supabase/client";
import { requireCurrentUserId } from "@/lib/supabase/auth";
import { dueDayKey } from "@/lib/views/viewState";

export type HomeTask = {
  id: string;
  taskName: string;
  status: string;
  dueDate: string | null;
  listId: string;
  creatorId: string;
};

export type MyWorkBuckets = {
  todo: HomeTask[];
  today: HomeTask[];
  overdue: HomeTask[];
  upcoming: HomeTask[];
  unscheduled: HomeTask[];
};

const EMPTY: MyWorkBuckets = {
  todo: [],
  today: [],
  overdue: [],
  upcoming: [],
  unscheduled: [],
};

type AnyRow = Record<string, unknown>;

function assertOk(error: { message?: string } | null, fallback: string) {
  if (error) throw new Error(error.message || fallback);
}

function mapTask(row: AnyRow): HomeTask {
  return {
    id: String(row.id),
    taskName: String(row.task_name),
    status: String(row.status),
    dueDate: row.due_date ? String(row.due_date) : null,
    listId: String(row.list_id),
    creatorId: row.creator_id ? String(row.creator_id) : "",
  };
}

async function visibleTasks(workspaceId: string): Promise<HomeTask[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("tasks")
    .select(
      "id, task_name, status, due_date, list_id, creator_id, lists!tasks_list_id_fkey!inner(space_id, spaces!inner(workspace_id))"
    )
    .eq("lists.spaces.workspace_id", workspaceId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(80);
  assertOk(error, "Could not load home tasks.");
  return (data ?? []).map((row) => mapTask(row as AnyRow));
}

export async function listMyWork(workspaceId: string): Promise<MyWorkBuckets> {
  if (!workspaceId) return EMPTY;
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const [tasks, assigned] = await Promise.all([
    visibleTasks(workspaceId),
    supabase.from("task_assignees").select("task_id").eq("user_id", userId),
  ]);
  assertOk(assigned.error, "Could not load assignments.");
  const assignedIds = new Set((assigned.data ?? []).map((row) => String(row.task_id)));
  const mine = tasks.filter((task) => task.creatorId === userId || assignedIds.has(task.id));
  const today = new Date().toISOString().slice(0, 10);
  const buckets: MyWorkBuckets = { ...EMPTY, todo: [], today: [], overdue: [], upcoming: [], unscheduled: [] };
  for (const task of mine) {
    if (task.status !== "completed") buckets.todo.push(task);
    const day = task.dueDate ? dueDayKey(new Date(task.dueDate)) : null;
    if (task.status === "completed") continue;
    if (!day) buckets.unscheduled.push(task);
    else if (day === today) buckets.today.push(task);
    else if (day < today) buckets.overdue.push(task);
    else buckets.upcoming.push(task);
  }
  return buckets;
}

export async function listAssignedToMe(workspaceId: string): Promise<HomeTask[]> {
  if (!workspaceId) return [];
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("task_assignees")
    .select("task_id")
    .eq("user_id", userId);
  assertOk(error, "Could not load assigned tasks.");
  const ids = new Set((data ?? []).map((row) => String(row.task_id)));
  const tasks = await visibleTasks(workspaceId);
  return tasks.filter((task) => ids.has(task.id));
}
