import {
  formatMinutesLabel,
  formatRelativeDate,
  relativeDateFromOffset,
} from "@/lib/dateHelpers";
import {
  mapChecklist,
  mapChecklistItem,
  mapChecklistTemplate,
  mapCustomStatus,
  mapFavorite,
  mapFolder,
  mapList,
  mapRecent,
  mapSidebarSection,
  mapSpace,
  mapSubtask,
  mapTag,
  mapTask,
  statusGroupFromDb,
  statusGroupToDbStatus,
} from "@/lib/supabase/mappers";
import { computeTimeEstimateRollup } from "@/lib/supabase/taskLifecycle";
import { TaskPriority, TaskStatus } from "@/app/(dashboard)/[id]/home/types";

describe("dateHelpers", () => {
  it("formats minutes into compact human-readable durations", () => {
    expect(formatMinutesLabel(null)).toBe("—");
    expect(formatMinutesLabel(0)).toBe("—");
    expect(formatMinutesLabel(45)).toBe("45m");
    expect(formatMinutesLabel(120)).toBe("2h");
    expect(formatMinutesLabel(135)).toBe("2h 15m");
  });

  it("formats relative dates for today, tomorrow, yesterday, and overdue", () => {
    expect(formatRelativeDate(null)).toEqual({ label: "—", tone: "none" });
    expect(formatRelativeDate(relativeDateFromOffset(0))).toEqual({
      label: "Today",
      tone: "today",
    });
    expect(formatRelativeDate(relativeDateFromOffset(1))).toEqual({
      label: "Tomorrow",
      tone: "upcoming",
    });
    expect(formatRelativeDate(relativeDateFromOffset(-1))).toEqual({
      label: "Yesterday",
      tone: "overdue",
    });
    expect(formatRelativeDate(relativeDateFromOffset(-4))).toEqual({
      label: "4d overdue",
      tone: "overdue",
    });
  });
});

describe("hierarchy and task lifecycle mappers", () => {
  it("maps status groups to and from canonical DB statuses", () => {
    expect(statusGroupToDbStatus("open")).toBe("todo");
    expect(statusGroupToDbStatus("active")).toBe("in_progress");
    expect(statusGroupToDbStatus("done")).toBe("completed");
    expect(statusGroupToDbStatus("closed")).toBe("completed");

    expect(statusGroupFromDb(undefined, "in_progress")).toBe("active");
    expect(statusGroupFromDb(undefined, "completed")).toBe("done");
    expect(statusGroupFromDb("closed", "todo")).toBe("closed");
  });

  it("maps folders, subfolders, spaces, lists, favorites, recents, and sidebar sections", () => {
    const space = mapSpace({
      id: "sp-1",
      name: "Engineering",
      position: 2,
      archived_at: "2026-01-01T00:00:00Z",
    });
    expect(space.position).toBe(2);
    expect(space.archivedAt).toBeTruthy();

    const folder = mapFolder({
      id: "fld-1",
      space_id: "sp-1",
      parent_folder_id: "fld-root",
      name: "Backend",
      color: "emerald-500",
      is_private: true,
      position: 1,
    });
    expect(folder.parentFolderId).toBe("fld-root");
    expect(folder.color).toBe("emerald-500");
    expect(folder.isPrivate).toBe(true);

    const list = mapList({
      id: "lst-1",
      space_id: "sp-1",
      folder_id: "fld-1",
      owner_id: "usr-1",
      priority: "high",
      info: "Sprint backlog",
      position: 3,
      name: "API Tasks",
    });
    expect(list.folderId).toBe("fld-1");
    expect(list.ownerId).toBe("usr-1");
    expect(list.priority).toBe("high");
    expect(list.info).toBe("Sprint backlog");

    const fav = mapFavorite({
      id: "fav-1",
      workspace_id: "ws-1",
      entity_type: "folder",
      entity_id: "fld-1",
      label: "Backend",
      position: 0,
    });
    expect(fav.entityType).toBe("folder");

    const rec = mapRecent({
      id: "rec-1",
      workspace_id: "ws-1",
      entity_type: "list",
      entity_id: "lst-1",
      label: "API Tasks",
      visited_at: "2026-01-01T12:00:00Z",
    });
    expect(rec.entityId).toBe("lst-1");

    const section = mapSidebarSection(
      {
        id: "sec-1",
        workspace_id: "ws-1",
        name: "Q4 Focus",
        position: 0,
        is_collapsed: true,
      },
      [
        {
          id: "item-1",
          sectionId: "sec-1",
          entityType: "list",
          entityId: "lst-1",
          position: 0,
        },
      ]
    );
    expect(section.isCollapsed).toBe(true);
    expect(section.items).toHaveLength(1);
  });

  it("maps extended tasks, subtasks, custom statuses, tags, and checklists", () => {
    const customStatus = mapCustomStatus({
      id: "st-1",
      workspace_id: "ws-1",
      list_id: null,
      name: "In QA",
      status_group: "active",
      color: "#ec4899",
      position: 4,
    });
    expect(customStatus.statusGroup).toBe("active");

    const tag = mapTag({
      id: "tag-1",
      workspace_id: "ws-1",
      name: "Backend",
      color: "#3b82f6",
    });

    const checklistItem = mapChecklistItem({
      id: "ci-1",
      checklist_id: "cl-1",
      content: "Run RLS audit",
      is_resolved: true,
      assignee_id: null,
      position: 0,
    });
    const checklist = mapChecklist(
      { id: "cl-1", task_id: "tsk-1", name: "Release", position: 0 },
      [checklistItem]
    );
    const tpl = mapChecklistTemplate({
      id: "tpl-1",
      workspace_id: "ws-1",
      name: "QA Checklist",
      items: ["Typecheck", "Build"],
    });
    expect(checklist.items[0].isResolved).toBe(true);
    expect(tpl.items).toEqual(["Typecheck", "Build"]);

    const task = mapTask(
      {
        id: "tsk-1",
        custom_id: "WS-42",
        list_id: "lst-1",
        parent_task_id: null,
        task_name: "Ship hierarchy",
        status: "in_progress",
        status_id: "st-1",
        status_group: "active",
        status_label: "In QA",
        priority: "urgent",
        time_estimate_minutes: 90,
        duration_minutes: 120,
        is_private: true,
        recurrence_rule: "weekly",
        position: 2,
      },
      [],
      { tags: [tag], checklists: [checklist], linkedListIds: ["lst-1", "lst-2"] }
    );

    expect(task.customId).toBe("WS-42");
    expect(task.status).toBe(TaskStatus.inProgress);
    expect(task.statusLabel).toBe("In QA");
    expect(task.priority).toBe(TaskPriority.urgent);
    expect(task.isPrivate).toBe(true);
    expect(task.recurrenceRule).toBe("weekly");
    expect(task.linkedListIds).toEqual(["lst-1", "lst-2"]);

    const sub = mapSubtask({
      id: "sub-1",
      task_id: "tsk-1",
      parent_subtask_id: "sub-0",
      name: "Nested step",
      status: "todo",
      time_estimate_minutes: 30,
      duration_minutes: 45,
      position: 1,
    });
    expect(sub.parentSubtaskId).toBe("sub-0");
    expect(sub.timeEstimateMinutes).toBe(30);
  });
});

describe("computeTimeEstimateRollup", () => {
  it("sums task estimate and nested subtask estimates safely", () => {
    const rollup = computeTimeEstimateRollup(60, [
      mapSubtask({
        id: "s1",
        task_id: "t1",
        parent_subtask_id: null,
        name: "Child 1",
        status: "todo",
        time_estimate_minutes: 30,
      }),
      mapSubtask({
        id: "s2",
        task_id: "t1",
        parent_subtask_id: "s1",
        name: "Grandchild 1",
        status: "completed",
        time_estimate_minutes: 15,
      }),
      mapSubtask({
        id: "s3",
        task_id: "t1",
        parent_subtask_id: null,
        name: "No estimate",
        status: "todo",
        time_estimate_minutes: null,
      }),
    ]);

    expect(rollup).toEqual({
      ownMinutes: 60,
      subtaskMinutes: 45,
      totalMinutes: 105,
    });
  });
});
