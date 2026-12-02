import type {
  Checklist,
  ChecklistItem,
  ChecklistTemplate,
  CustomStatus,
  FavoriteItem,
  Folder,
  HierarchyEntityType,
  List,
  RecentItem,
  SidebarSection,
  SidebarSectionItem,
  Space,
  StatusGroup,
  SubtaskNode,
  Tag,
  Task,
  User,
  UserAssociation,
  Workspace,
} from "@/app/server-actions/types";
import { Role } from "@/app/server-actions/types";
import { TaskPriority, TaskStatus } from "@/app/(dashboard)/[id]/home/types";
import { toDateOrNull, toTimestamp } from "@/lib/timestamp";

type Row = Record<string, unknown>;

const DEFAULT_FILTERS_STATE: Space["filtersState"] = {
  isOpen: false,
  searchQuery: "",
  assignedToMe: false,
  assignedTo: [],
  statuses: [],
};

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asBoolean(value: unknown): boolean {
  return value === true;
}

function asDateString(value: unknown): string {
  const date = toDateOrNull(value as string | Date | null | undefined);
  return date ? date.toISOString() : new Date(0).toISOString();
}

function toRole(value: unknown): Role {
  switch (String(value).toUpperCase()) {
    case "ADMIN":
      return Role.admin;
    case "GUEST":
      return Role.guest;
    default:
      return Role.member;
  }
}

export function roleToDb(role: Role | string): "ADMIN" | "MEMBER" | "GUEST" {
  const normalized = String(role).toUpperCase();
  if (normalized === "ADMIN" || normalized === "Admin") return "ADMIN";
  if (normalized === "GUEST" || normalized === "Guest") return "GUEST";
  return "MEMBER";
}

export function statusToDb(status: TaskStatus | string): string {
  switch (status) {
    case TaskStatus.inProgress:
      return "in_progress";
    case TaskStatus.completed:
      return "completed";
    case TaskStatus.todo:
    default:
      return "todo";
  }
}

export function priorityToDb(priority: TaskPriority | string): string {
  const value = String(priority);
  if (value === TaskPriority.urgent) return "urgent";
  if (value === TaskPriority.high) return "high";
  if (value === TaskPriority.normal) return "normal";
  if (value === TaskPriority.low) return "low";
  return "";
}

export function statusFromDb(value: unknown): TaskStatus {
  switch (String(value)) {
    case "in_progress":
      return TaskStatus.inProgress;
    case "completed":
      return TaskStatus.completed;
    default:
      return TaskStatus.todo;
  }
}

export function priorityFromDb(value: unknown): TaskPriority {
  switch (String(value)) {
    case "urgent":
      return TaskPriority.urgent;
    case "high":
      return TaskPriority.high;
    case "normal":
      return TaskPriority.normal;
    case "low":
      return TaskPriority.low;
    default:
      return TaskPriority.none;
  }
}

/** Minutes are the canonical Postgres representation of a time estimate. */
export function minutesToLegacyDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  return new Date(minutes * 60 * 1000);
}

export function legacyDateToMinutes(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return Math.max(0, Math.round(value.getTime() / 60_000));
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : null;
}

export function mapProfile(row: Row): User {
  return {
    id: asString(row.id),
    signUpFullName: asString(row.full_name, "Unregistered"),
    signUpEmail: asString(row.email).toLowerCase(),
    activeWorkspace: asString(row.active_workspace_id),
    lastActive: toTimestamp(
      (row.updated_at ?? row.created_at) as string | Date | null | undefined
    ),
    userId: asString(row.id),
  };
}

export function mapWorkspace(row: Row): Workspace {
  return {
    id: asString(row.id),
    name: asString(row.name, "Workspace"),
    createdAt: asDateString(row.created_at),
    description: asString(row.description),
  };
}

export function statusGroupToDbStatus(group: StatusGroup): "todo" | "in_progress" | "completed" {
  switch (group) {
    case "active":
      return "in_progress";
    case "done":
    case "closed":
      return "completed";
    case "open":
    default:
      return "todo";
  }
}

export function statusGroupFromDb(value: unknown, fallbackStatus?: unknown): StatusGroup {
  const normalized = String(value || "").toLowerCase();
  if (normalized === "open" || normalized === "active" || normalized === "done" || normalized === "closed") {
    return normalized;
  }
  const s = String(fallbackStatus || "");
  if (s === "in_progress") return "active";
  if (s === "completed") return "done";
  return "open";
}

export function mapSpace(row: Row): Space {
  return {
    id: asString(row.id),
    createdAt: asDateString(row.created_at),
    name: asString(row.name, "Space"),
    isPrivate: asBoolean(row.is_private),
    desc: asString(row.description),
    position: typeof row.position === "number" ? row.position : 0,
    archivedAt: row.archived_at ? asDateString(row.archived_at) : null,
    deletedAt: row.deleted_at ? asDateString(row.deleted_at) : null,
    icon: {
      activeColor: asString(row.icon_active_color, "indigo-500"),
      selectedIconName: asString(row.icon_name),
    },
    filtersState: { ...DEFAULT_FILTERS_STATE },
  };
}

export function mapFolder(row: Row): Folder {
  return {
    id: asString(row.id),
    spaceId: asString(row.space_id),
    parentFolderId: row.parent_folder_id ? asString(row.parent_folder_id) : null,
    name: asString(row.name, "Folder"),
    color: asString(row.color, "indigo-500"),
    isPrivate: asBoolean(row.is_private),
    position: typeof row.position === "number" ? row.position : 0,
    archivedAt: row.archived_at ? asDateString(row.archived_at) : null,
    deletedAt: row.deleted_at ? asDateString(row.deleted_at) : null,
    createdAt: asDateString(row.created_at),
  };
}

export function mapList(row: Row): List {
  return {
    id: asString(row.id),
    spaceId: row.space_id ? asString(row.space_id) : undefined,
    folderId: row.folder_id ? asString(row.folder_id) : null,
    ownerId: row.owner_id ? asString(row.owner_id) : null,
    priority: asString(row.priority),
    info: asString(row.info),
    color: asString(row.color),
    position: typeof row.position === "number" ? row.position : 0,
    archivedAt: row.archived_at ? asDateString(row.archived_at) : null,
    deletedAt: row.deleted_at ? asDateString(row.deleted_at) : null,
    createdAt: asDateString(row.created_at),
    name: asString(row.name, "List"),
    isPrivate: asBoolean(row.is_private),
  };
}

export function mapCustomStatus(row: Row): CustomStatus {
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    listId: row.list_id ? asString(row.list_id) : null,
    name: asString(row.name, "To do"),
    statusGroup: statusGroupFromDb(row.status_group),
    color: asString(row.color, "#656f7d"),
    position: typeof row.position === "number" ? row.position : 0,
  };
}

export function mapTag(row: Row): Tag {
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    name: asString(row.name),
    color: asString(row.color, "#6366f1"),
  };
}

export function mapChecklistItem(row: Row): ChecklistItem {
  return {
    id: asString(row.id),
    checklistId: asString(row.checklist_id),
    content: asString(row.content),
    isResolved: asBoolean(row.is_resolved),
    assigneeId: row.assignee_id ? asString(row.assignee_id) : null,
    position: typeof row.position === "number" ? row.position : 0,
  };
}

export function mapChecklist(row: Row, items: ChecklistItem[] = []): Checklist {
  return {
    id: asString(row.id),
    taskId: asString(row.task_id),
    name: asString(row.name, "Checklist"),
    position: typeof row.position === "number" ? row.position : 0,
    items,
  };
}

export function mapChecklistTemplate(row: Row): ChecklistTemplate {
  const rawItems = Array.isArray(row.items) ? row.items : [];
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    name: asString(row.name, "Template"),
    items: rawItems.map((item) => String(item)),
  };
}

export function mapFavorite(row: Row): FavoriteItem {
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    entityType: (asString(row.entity_type, "list") as HierarchyEntityType),
    entityId: asString(row.entity_id),
    label: asString(row.label),
    position: typeof row.position === "number" ? row.position : 0,
  };
}

export function mapRecent(row: Row): RecentItem {
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    entityType: (asString(row.entity_type, "list") as HierarchyEntityType),
    entityId: asString(row.entity_id),
    label: asString(row.label),
    visitedAt: asDateString(row.visited_at),
  };
}

export function mapSidebarSection(
  row: Row,
  items: SidebarSectionItem[] = []
): SidebarSection {
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    name: asString(row.name, "Section"),
    position: typeof row.position === "number" ? row.position : 0,
    isCollapsed: asBoolean(row.is_collapsed),
    items,
  };
}

export function mapTask(
  row: Row,
  assignees: User[] = [],
  extras?: {
    watchers?: User[];
    tags?: Tag[];
    checklists?: Checklist[];
    linkedListIds?: string[];
  }
): Task {
  return {
    id: asString(row.id),
    customId: asString(row.custom_id) || undefined,
    listId: row.list_id ? asString(row.list_id) : undefined,
    parentTaskId: row.parent_task_id ? asString(row.parent_task_id) : null,
    taskName: asString(row.task_name),
    assignees,
    watchers: extras?.watchers ?? [],
    tags: extras?.tags ?? [],
    checklists: extras?.checklists ?? [],
    linkedListIds: extras?.linkedListIds ?? (row.list_id ? [asString(row.list_id)] : []),
    createdAt: toTimestamp(row.created_at as string | Date | null | undefined),
    status: statusFromDb(row.status),
    statusId: row.status_id ? asString(row.status_id) : null,
    statusGroup: statusGroupFromDb(row.status_group, row.status),
    statusLabel: asString(row.status_label) || statusFromDb(row.status),
    startDate: toDateOrNull(row.start_date as string | Date | null | undefined),
    dueDate: toDateOrNull(row.due_date as string | Date | null | undefined),
    baselineStart: toDateOrNull(row.baseline_start as string | Date | null | undefined),
    baselineDue: toDateOrNull(row.baseline_due as string | Date | null | undefined),
    timeEstimate: minutesToLegacyDate(row.time_estimate_minutes),
    timeEstimateMinutes:
      typeof row.time_estimate_minutes === "number"
        ? row.time_estimate_minutes
        : null,
    durationMinutes:
      typeof row.duration_minutes === "number" ? row.duration_minutes : null,
    priority: priorityFromDb(row.priority),
    lastUpdated: toTimestamp(
      (row.updated_at ?? row.created_at) as string | Date | null | undefined
    ),
    details: asString(row.details),
    isPrivate: asBoolean(row.is_private),
    recurrenceRule: asString(row.recurrence_rule),
    recurrenceNextAt: toDateOrNull(
      row.recurrence_next_at as string | Date | null | undefined
    ),
    position: typeof row.position === "number" ? row.position : 0,
    archivedAt: row.archived_at ? asDateString(row.archived_at) : null,
    deletedAt: row.deleted_at ? asDateString(row.deleted_at) : null,
    subtasks: [],
  };
}

export function mapSubtask(row: Row): SubtaskNode {
  return {
    id: asString(row.id),
    taskId: asString(row.task_id),
    parentSubtaskId: row.parent_subtask_id ? asString(row.parent_subtask_id) : null,
    subTaskName: asString(row.name),
    subTaskStatus: asString(row.status),
    startDate: toDateOrNull(row.start_date as string | Date | null | undefined),
    dueDate: toDateOrNull(row.due_date as string | Date | null | undefined),
    assignees: asString(row.assignee_ids),
    timeEstimate: row.time_estimate_minutes != null ? String(row.time_estimate_minutes) : "",
    timeEstimateMinutes:
      typeof row.time_estimate_minutes === "number"
        ? row.time_estimate_minutes
        : null,
    durationMinutes:
      typeof row.duration_minutes === "number" ? row.duration_minutes : null,
    priority: asString(row.priority),
    details: asString(row.details),
    position: typeof row.position === "number" ? row.position : 0,
    archivedAt: row.archived_at ? asDateString(row.archived_at) : null,
    deletedAt: row.deleted_at ? asDateString(row.deleted_at) : null,
  };
}

export function mapUserAssociation(row: Row, profile?: Row): UserAssociation {
  const email = asString(row.email ?? profile?.email).toLowerCase();
  const fullName = asString(row.full_name ?? profile?.full_name, "Unregistered");
  return {
    id: asString(row.id),
    userId: asString(row.user_id),
    userEmail: email,
    userFullName: fullName,
    userLastActive: toTimestamp(row.joined_at as string | Date | null | undefined),
    workspaceId: asString(row.workspace_id),
    role: toRole(row.role),
    joinedAt:
      toDateOrNull(row.joined_at as string | Date | null | undefined) ?? new Date(0),
  };
}
