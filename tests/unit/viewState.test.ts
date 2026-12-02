import {
  agendaOccurrenceDays,
  applyViewQuery,
  canEditReminder,
  criticalPath,
  dateAtLocalHour,
  dateFromDayKey,
  defaultViewId,
  dragWeekdayRange,
  dueDayKey,
  localHour,
  favoriteHref,
  groupTasks,
  importantInboxSuppressed,
  nextWeekday,
  reminderIsHidden,
  searchHitVisible,
  shiftDayKey,
  slackDays,
  tasksToCsv,
  workloadCapacityScope,
} from "@/lib/views/viewState";

const tasks = [
  { id: "1", taskName: "Alpha", status: "To do", priority: "High", dueDate: new Date("2026-12-02T12:00:00.000Z"), position: 2 },
  { id: "2", taskName: "Bravo", status: "In Progress", priority: "Low", dueDate: new Date("2026-12-01T12:00:00.000Z"), position: 0 },
  { id: "3", taskName: "alpha two", status: "To do", priority: "High", dueDate: null, position: 1 },
];

describe("view state", () => {
  it("filters by status and search, then sorts by name", () => {
    const shown = applyViewQuery(tasks, {
      filter: { status: "To do", priority: "", search: "alpha" },
      sortField: "name",
      sortDirection: "asc",
      groupBy: "status",
    });
    expect(shown.map((task) => task.id)).toEqual(["1", "3"]);
  });

  it("sorts missing due dates after dated tasks", () => {
    const shown = applyViewQuery(tasks, {
      filter: { status: "", priority: "", search: "" },
      sortField: "due",
      sortDirection: "asc",
      groupBy: "none",
    });
    expect(shown.map((task) => task.id)).toEqual(["2", "1", "3"]);
  });

  it("groups by status and keeps an empty Completed column", () => {
    const groups = groupTasks(tasks, "status");
    expect(groups.map((group) => group.label)).toEqual(["To do", "In Progress", "Completed"]);
    expect(groups[2].tasks).toHaveLength(0);
  });

  it("applies OR rules and hides closed tasks", () => {
    const shown = applyViewQuery(tasks, {
      filter: {
        status: "",
        priority: "",
        search: "",
        logic: "or",
        rules: [
          { field: "priority", value: "Low" },
          { field: "status", value: "To do" },
        ],
        hideClosed: true,
      },
      sortField: "position",
      sortDirection: "asc",
      groupBy: "status",
    });
    expect(shown.map((task) => task.id).sort()).toEqual(["1", "2", "3"]);
  });

  it("finds the longer dependency chain and skips weekends", () => {
    expect(criticalPath(
      [{ source: "a", target: "b" }, { source: "b", target: "c" }, { source: "a", target: "c" }],
      { a: 2, b: 3, c: 1 }
    )).toEqual(["a", "b", "c"]);
    expect(nextWeekday("2026-12-05")).toBe("2026-12-07");
    expect(tasksToCsv([{ taskName: 'Say "hi"', status: "To do", priority: "", dueDate: null }])).toContain('"Say ""hi"""');
  });

  it("keeps Me mode, slack, custom CSV columns, reminder rights, search assignees, and mute", () => {
    const mine = applyViewQuery(
      [
        { taskName: "Mine", status: "To do", priority: "", dueDate: null, assigneeIds: ["user-1"] },
        { taskName: "Other", status: "To do", priority: "", dueDate: null, assigneeIds: ["user-2"] },
      ],
      {
        filter: { status: "", priority: "", search: "", me: true, logic: "and", rules: [{ field: "status", value: "To do" }] },
        sortField: "name",
        sortDirection: "asc",
        sorts: [{ field: "due", direction: "asc" }, { field: "name", direction: "asc" }],
        groupBy: "status",
      },
      { userId: "user-1" }
    );
    expect(mine.map((task) => task.taskName)).toEqual(["Mine"]);
    expect(criticalPath([{ source: "a", target: "c" }], { a: 1, b: 1, c: 1 })).toContain("a");
    expect(slackDays("2026-12-01", "2026-12-04")).toBe(2);
    const csv = tasksToCsv(
      [{ taskName: "A", status: "To do", priority: "", dueDate: null, assigneeIds: ["u"], tagNames: ["bug"], customText: "5" }],
      [{ header: "Points", value: (task) => task.customText ?? "" }]
    );
    expect(csv.split("\n")[0]).toBe("Task,Status,Priority,Due,Assignees,Tags,Points");
    expect(canEditReminder("outsider", "creator", "assignee")).toBe(false);
    expect(canEditReminder("assignee", "creator", "assignee")).toBe(true);
    expect(searchHitVisible({ kind: "task", id: "t1" }, "u2", { t1: ["u1"] }, {})).toBe(false);
    expect(searchHitVisible({ kind: "subtask", id: "s1" }, "u1", { t1: ["u1"] }, { s1: "t1" })).toBe(true);
    expect(importantInboxSuppressed("mention", true)).toBe(true);
    expect(importantInboxSuppressed("status", true)).toBe(false);
  });

  it("matches a stored custom-field value, hides a CSV column, and keeps the other close rules", () => {
    const shown = applyViewQuery(
      [
        { taskName: "With points", status: "To do", priority: "", dueDate: null, customValues: { points: "8" } },
        { taskName: "Without", status: "To do", priority: "", dueDate: null, customValues: { points: "3" } },
      ],
      {
        filter: { status: "", priority: "", search: "", logic: "and", rules: [{ field: "custom", value: "8" }] },
        sortField: "name",
        sortDirection: "asc",
        groupBy: "none",
      }
    );
    expect(shown.map((task) => task.taskName)).toEqual(["With points"]);
    expect(defaultViewId([{ id: "other", visibility: "private" }, { id: "open", visibility: "default" }])).toBe("open");
    const csv = tasksToCsv(
      [{ taskName: "A", status: "To do", priority: "High", dueDate: null }],
      [{ header: "Points", value: () => "8" }],
      ["Priority"]
    );
    expect(csv.split("\n")[0]).toBe("Task,Status,Due,Assignees,Tags,Points");
    expect(csv.includes("Priority")).toBe(false);
    expect(agendaOccurrenceDays("2026-11-30", "daily", "2026-12-01")).not.toContain("2026-11-30");
    expect(agendaOccurrenceDays("2026-11-30", "daily", "2026-12-01")[0]).toBe("2026-12-01");
    expect(workloadCapacityScope("ws-1", "user-1")).toEqual({ workspaceId: "ws-1", userId: "user-1" });
    expect(reminderIsHidden("2026-12-02T00:00:00.000Z", "2026-12-01T00:00:00.000Z")).toBe(true);
    expect(reminderIsHidden("2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z")).toBe(false);
    expect(favoriteHref("ws-1", "list", "list-1")).toBe("/ws-1/l/list-1");
    expect(favoriteHref("ws-1", "task", "task-1").endsWith("/home")).toBe(false);
  });

  it("places 06:00 and 21:00 locally and skips weekend due dates", () => {
    const morning = new Date(2026, 11, 1, 6, 0, 0, 0);
    const evening = new Date(2026, 11, 1, 21, 0, 0, 0);
    expect(localHour(morning)).toBe(6);
    expect(localHour(evening)).toBe(21);
    const dropped = dateAtLocalHour("2026-12-01", 21);
    expect(dropped.getHours()).toBe(21);
    expect(dragWeekdayRange("2026-12-03", "2026-12-04", 1)).toEqual({ start: "2026-12-04", due: "2026-12-07" });
    expect(dragWeekdayRange("2026-12-04", "2026-12-04", 1)).toEqual({ start: "2026-12-07", due: "2026-12-07" });
  });

  it("keeps calendar day keys on the UTC day", () => {
    const key = dueDayKey(dateFromDayKey("2026-12-15"));
    expect(key).toBe("2026-12-15");
    expect(shiftDayKey("2026-12-15", 2)).toBe("2026-12-17");
  });
});
