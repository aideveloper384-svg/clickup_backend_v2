import { TaskPriority, TaskStatus } from "../(dashboard)/[id]/home/types";
import { Timestamp } from "@/lib/timestamp";

export type StatusGroup = "open" | "active" | "done" | "closed";

export type CustomStatus = {
  id: string;
  workspaceId: string;
  listId: string | null;
  name: string;
  statusGroup: StatusGroup;
  color: string;
  position: number;
};

export type Tag = {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
};

export type ChecklistItem = {
  id: string;
  checklistId: string;
  content: string;
  isResolved: boolean;
  assigneeId: string | null;
  position: number;
};

export type Checklist = {
  id: string;
  taskId: string;
  name: string;
  position: number;
  items: ChecklistItem[];
};

export type ChecklistTemplate = {
  id: string;
  workspaceId: string;
  name: string;
  items: string[];
};

export type SubtaskNode = {
  id: string;
  taskId: string;
  parentSubtaskId: string | null;
  subTaskName: string;
  subTaskStatus: string;
  dueDate: Date | null;
  startDate: Date | null;
  assignees: string;
  timeEstimate: string;
  timeEstimateMinutes: number | null;
  durationMinutes: number | null;
  priority: string;
  details: string;
  position: number;
  archivedAt: string | null;
  deletedAt: string | null;
};

export type Task = {
  id?: string;
  customId?: string;
  listId?: string;
  parentTaskId?: string | null;
  taskName: string;
  assignees: User[];
  watchers?: User[];
  tags?: Tag[];
  checklists?: Checklist[];
  linkedListIds?: string[];
  createdAt: Timestamp;
  status: TaskStatus;
  statusId?: string | null;
  statusGroup?: StatusGroup;
  statusLabel?: string;
  startDate?: Date | null;
  dueDate: Date | null;
  baselineStart?: Date | null;
  baselineDue?: Date | null;
  timeEstimate: Date | null;
  timeEstimateMinutes?: number | null;
  durationMinutes?: number | null;
  priority: TaskPriority;
  lastUpdated: Timestamp;
  details: string;
  isPrivate?: boolean;
  recurrenceRule?: string;
  recurrenceNextAt?: Date | null;
  position?: number;
  archivedAt?: string | null;
  deletedAt?: string | null;
  subtasks?: Task[];
};

export type User = {
  id: string;
  signUpFullName: string;
  signUpEmail: string;
  activeWorkspace: string;
  lastActive: Timestamp;
  userId: string;
};

export interface Project {
  id?: string;
  name?: string;
  createdAt?: string;
  desc?: string;
  userId?: string;
  workspaceId?: string;
  isPrivate?: boolean;
  tasks: Task[];
}

export interface Workspace {
  id: string;
  name: string;
  createdAt: string;
  description: string;
  taskPrefix?: string;
}

export type Space = {
  id: string;
  createdAt?: string;
  name: string;
  isPrivate: boolean;
  desc?: string;
  icon?: Icon;
  position?: number;
  archivedAt?: string | null;
  deletedAt?: string | null;
  filtersState: {
    isOpen: boolean;
    searchQuery: string;
    assignedToMe: boolean;
    assignedTo: string[];
    statuses: string[];
  };
};

export type NewDefaultSpace = Omit<Space, "id" | "createdAt">;

export interface Folder {
  id: string;
  spaceId: string;
  parentFolderId: string | null;
  name: string;
  color: string;
  isPrivate: boolean;
  position: number;
  archivedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

export interface List {
  id: string;
  spaceId?: string;
  folderId?: string | null;
  ownerId?: string | null;
  priority?: string;
  info?: string;
  color?: string;
  position?: number;
  archivedAt?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  name: string;
  isPrivate: boolean;
}

export type HierarchyEntityType = "space" | "folder" | "list" | "task";

export interface FavoriteItem {
  id: string;
  workspaceId: string;
  entityType: HierarchyEntityType;
  entityId: string;
  label: string;
  position: number;
}

export interface RecentItem {
  id: string;
  workspaceId: string;
  entityType: HierarchyEntityType;
  entityId: string;
  label: string;
  visitedAt: string;
}

export interface SidebarSectionItem {
  id: string;
  sectionId: string;
  entityType: "space" | "folder" | "list";
  entityId: string;
  position: number;
}

export interface SidebarSection {
  id: string;
  workspaceId: string;
  name: string;
  position: number;
  isCollapsed: boolean;
  items: SidebarSectionItem[];
}

export enum Role {
  admin = "Admin",
  member = "Member",
  guest = "Guest",
}

export type UserAssociation = {
  id: string;
  userId: User["id"];
  userEmail: User["signUpEmail"];
  userFullName: User["signUpFullName"];
  userLastActive: User["lastActive"];
  workspaceId: Workspace["id"];
  role: Role;
  joinedAt: Date;
};

export type UserTaskAssociation = {
  id: string;
  userId: string;
  taskId: string;
};

export type Icon = {
  activeColor: string;
  selectedIconName: string | null;
};
