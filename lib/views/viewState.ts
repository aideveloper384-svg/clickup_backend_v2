export type ViewType =
  | "list"
  | "board"
  | "calendar"
  | "table"
  | "gantt"
  | "timeline"
  | "workload"
  | "map"
  | "activity"
  | "everything"
  | "embed";
export type SortField = "position" | "name" | "due";
export type SortDirection = "asc" | "desc";
export type GroupBy = "status" | "priority" | "none";

export type FilterRule = {
  field: "status" | "assignee" | "priority" | "due" | "tag" | "custom";
  value: string;
};

export type ViewFilter = {
  status: string;
  priority: string;
  search: string;
  logic?: "and" | "or";
  rules?: FilterRule[];
  me?: boolean;
  assigneeId?: string;
  hideClosed?: boolean;
};

export type SortLevel = { field: SortField; direction: SortDirection };

export type ViewQuery = {
  filter: ViewFilter;
  sortField: SortField;
  sortDirection: SortDirection;
  sorts?: SortLevel[];
  groupBy: GroupBy;
  subgroup?: GroupBy;
};

export type ViewTask = {
  id?: string;
  taskName: string;
  status: string;
  priority: string;
  dueDate: Date | null;
  startDate?: Date | null;
  position?: number;
  assigneeIds?: string[];
  tagNames?: string[];
  customText?: string;
  customValues?: Record<string, string>;
};

export const EMPTY_VIEW_QUERY: ViewQuery = {
  filter: { status: "", priority: "", search: "" },
  sortField: "position",
  sortDirection: "asc",
  groupBy: "status",
};

export const STATUS_ORDER = ["To do", "In Progress", "Completed"] as const;

function ruleMatches(task: ViewTask, rule: FilterRule): boolean {
  if (rule.field === "status") return task.status === rule.value;
  if (rule.field === "priority") return task.priority === rule.value;
  if (rule.field === "assignee") return (task.assigneeIds ?? []).includes(rule.value);
  if (rule.field === "tag") return (task.tagNames ?? []).some((tag) => tag.toLowerCase() === rule.value.toLowerCase());
  if (rule.field === "custom") {
    const stored = Object.values(task.customValues ?? {});
    return stored.some((value) => value.toLowerCase().includes(rule.value.toLowerCase()));
  }
  const day = dueDayKey(task.dueDate);
  return Boolean(day && day === rule.value);
}

export function applyViewQuery<T extends ViewTask>(
  tasks: T[],
  query: ViewQuery,
  options?: { userId?: string }
): T[] {
  const search = query.filter.search.trim().toLowerCase();
  const rules = query.filter.rules ?? [];
  const filtered = tasks.filter((task) => {
    if (query.filter.hideClosed && task.status === "Completed") return false;
    if (query.filter.status && task.status !== query.filter.status) return false;
    if (query.filter.priority && task.priority !== query.filter.priority) return false;
    if (query.filter.assigneeId && !(task.assigneeIds ?? []).includes(query.filter.assigneeId)) return false;
    if (query.filter.me && options?.userId && !(task.assigneeIds ?? []).includes(options.userId)) return false;
    if (search && !task.taskName.toLowerCase().includes(search)) return false;
    if (rules.length === 0) return true;
    const matches = rules.map((rule) => ruleMatches(task, rule));
    return query.filter.logic === "or" ? matches.some(Boolean) : matches.every(Boolean);
  });
  const levels: SortLevel[] =
    query.sorts && query.sorts.length > 0
      ? query.sorts
      : [{ field: query.sortField, direction: query.sortDirection }];
  return [...filtered].sort((a, b) => {
    for (const level of levels) {
      const diff = compareTasks(a, b, level.field) * (level.direction === "asc" ? 1 : -1);
      if (diff !== 0) return diff;
    }
    return 0;
  });
}

export function groupTasks<T extends ViewTask>(tasks: T[], groupBy: GroupBy): { id: string; label: string; tasks: T[] }[] {
  if (groupBy === "none") return [{ id: "all", label: "All tasks", tasks }];
  if (groupBy === "priority") {
    const labels = ["Urgent", "High", "Normal", "Low", ""];
    return labels.map((label) => ({
      id: label || "none",
      label: label || "No priority",
      tasks: tasks.filter((task) => (task.priority || "") === label),
    }));
  }
  return STATUS_ORDER.map((status) => ({
    id: status,
    label: status,
    tasks: tasks.filter((task) => task.status === status),
  }));
}

export function dueDayKey(value: Date | null | undefined): string | null {
  if (!value || Number.isNaN(value.getTime())) return null;
  return value.toISOString().slice(0, 10);
}

export function dateFromDayKey(dayKey: string): Date {
  return new Date(`${dayKey}T12:00:00.000Z`);
}

export function shiftDayKey(dayKey: string, days: number): string {
  const date = dateFromDayKey(dayKey);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function nextWeekday(dayKey: string): string {
  let cursor = dayKey;
  for (let i = 0; i < 3; i += 1) {
    const day = dateFromDayKey(cursor).getUTCDay();
    if (day !== 0 && day !== 6) return cursor;
    cursor = shiftDayKey(cursor, 1);
  }
  return cursor;
}

export function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function localHour(date: Date): number {
  return date.getHours();
}

export function dateAtLocalHour(dayKey: string, hour: number): Date {
  const [year, month, day] = dayKey.split("-").map(Number);
  return new Date(year, month - 1, day, hour, 0, 0, 0);
}

function isWeekendKey(dayKey: string): boolean {
  const day = dateFromDayKey(dayKey).getUTCDay();
  return day === 0 || day === 6;
}

export function weekdayCount(start: string, due: string): number {
  let count = 0;
  let cursor = start <= due ? start : due;
  const end = start <= due ? due : start;
  for (let index = 0; index < 400 && cursor <= end; index += 1) {
    if (!isWeekendKey(cursor)) count += 1;
    cursor = shiftDayKey(cursor, 1);
  }
  return Math.max(1, count);
}

export function dragWeekdayRange(start: string, due: string, dayDelta: number): { start: string; due: string } {
  const count = weekdayCount(start, due);
  const nextStart = nextWeekday(shiftDayKey(start, dayDelta));
  let cursor = nextStart;
  let remaining = count - 1;
  while (remaining > 0) {
    cursor = shiftDayKey(cursor, 1);
    if (!isWeekendKey(cursor)) remaining -= 1;
  }
  return { start: nextStart, due: cursor };
}

export function criticalPath(edges: { source: string; target: string }[], durations: Record<string, number>): string[] {
  const nodes = new Set<string>(Object.keys(durations));
  for (const edge of edges) {
    nodes.add(edge.source);
    nodes.add(edge.target);
  }
  const incoming = new Map<string, string[]>();
  for (const id of nodes) incoming.set(id, []);
  for (const edge of edges) incoming.get(edge.target)?.push(edge.source);
  const score = new Map<string, { length: number; path: string[] }>();
  const visit = (id: string, stack: Set<string>): { length: number; path: string[] } => {
    const cached = score.get(id);
    if (cached) return cached;
    if (stack.has(id)) return { length: durations[id] ?? 1, path: [id] };
    stack.add(id);
    let best = { length: durations[id] ?? 1, path: [id] };
    for (const source of incoming.get(id) ?? []) {
      const previous = visit(source, stack);
      const length = previous.length + (durations[id] ?? 1);
      if (length > best.length) best = { length, path: [...previous.path, id] };
    }
    stack.delete(id);
    score.set(id, best);
    return best;
  };
  let winner: string[] = [];
  let longest = 0;
  for (const id of nodes) {
    const result = visit(id, new Set());
    if (result.length > longest) {
      longest = result.length;
      winner = result.path;
    }
  }
  return winner;
}

export function tasksToCsv(
  tasks: ViewTask[],
  extraColumns: { header: string; value: (task: ViewTask) => string }[] = [],
  hiddenHeaders: string[] = []
): string {
  const hidden = new Set(hiddenHeaders);
  const columns: { header: string; value: (task: ViewTask) => string }[] = [
    { header: "Task", value: (task: ViewTask) => task.taskName },
    { header: "Status", value: (task: ViewTask) => task.status },
    { header: "Priority", value: (task: ViewTask) => task.priority },
    { header: "Due", value: (task: ViewTask) => dueDayKey(task.dueDate) ?? "" },
    { header: "Assignees", value: (task: ViewTask) => (task.assigneeIds ?? []).join(" ") },
    { header: "Tags", value: (task: ViewTask) => (task.tagNames ?? []).join(" ") },
    ...extraColumns,
  ].filter((column) => !hidden.has(column.header));
  const lines = [columns.map((column) => column.header).join(",")];
  for (const task of tasks) {
    lines.push(columns.map((column) => `"${String(column.value(task)).replace(/"/g, '""')}"`).join(","));
  }
  return lines.join("\n");
}

export function customValuesByTask(rows: { task_id: string; field_id: string; value: unknown }[]): Record<string, Record<string, string>> {
  const map: Record<string, Record<string, string>> = {};
  for (const row of rows) {
    const taskId = String(row.task_id);
    const text = row.value == null ? "" : typeof row.value === "string" ? row.value : JSON.stringify(row.value);
    map[taskId] = { ...(map[taskId] ?? {}), [String(row.field_id)]: text };
  }
  return map;
}

export function defaultViewId(views: { id: string; visibility: string }[]): string {
  return views.find((view) => view.visibility === "default")?.id ?? "";
}

export function agendaOccurrenceDays(start: string, rule: string, today: string): string[] {
  const days = [start];
  const normalized = rule.toLowerCase();
  if (normalized === "daily") {
    for (let index = 1; index <= 30; index += 1) days.push(shiftDayKey(start, index));
  } else if (normalized === "weekly") {
    for (let index = 1; index <= 5; index += 1) days.push(shiftDayKey(start, index * 7));
  }
  const limit = shiftDayKey(today, 30);
  return days.filter((day) => day >= today && day <= limit);
}

export function reminderIsHidden(snoozedUntil: string | null, nowIso: string): boolean {
  return Boolean(snoozedUntil && snoozedUntil > nowIso);
}

export function favoriteHref(workspaceId: string, entityType: string, entityId: string): string {
  if (entityType === "task") return `/t/${entityId}`;
  if (entityType === "space" || entityType === "folder") return `/${workspaceId}/o/${entityId}`;
  return `/${workspaceId}/l/${entityId}`;
}

export function workloadCapacityScope(workspaceId: string, userId: string) {
  return { workspaceId, userId };
}

export function slackDays(predecessorDue: string, successorStart: string): number {
  const gap = (dateFromDayKey(successorStart).getTime() - dateFromDayKey(predecessorDue).getTime()) / 86400000 - 1;
  return Math.max(0, Math.round(gap));
}

export function importantInboxSuppressed(kind: string, muted: boolean): boolean {
  return muted && (kind === "assignment" || kind === "mention");
}

export function canEditReminder(userId: string, creatorId: string, assigneeId: string | null): boolean {
  return userId === creatorId || (assigneeId != null && userId === assigneeId);
}

export function searchHitVisible(
  hit: { kind: string; id: string },
  assigneeId: string,
  taskAssignees: Record<string, string[]>,
  subtaskParents: Record<string, string>
): boolean {
  if (!assigneeId) return true;
  if (hit.kind === "task") return (taskAssignees[hit.id] ?? []).includes(assigneeId);
  if (hit.kind === "subtask") return (taskAssignees[subtaskParents[hit.id] ?? ""] ?? []).includes(assigneeId);
  return true;
}

function compareTasks(a: ViewTask, b: ViewTask, field: SortField): number {
  if (field === "name") return a.taskName.localeCompare(b.taskName);
  if (field === "due") {
    const aTime = a.dueDate ? a.dueDate.getTime() : Number.POSITIVE_INFINITY;
    const bTime = b.dueDate ? b.dueDate.getTime() : Number.POSITIVE_INFINITY;
    return aTime - bTime;
  }
  return (a.position ?? 0) - (b.position ?? 0);
}
