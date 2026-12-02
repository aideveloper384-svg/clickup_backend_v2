"use client";

import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTasksQuery } from "@/hooks/useTaskQuery";
import { useData } from "@/context/DataProvider/DataProvider";
import { TaskTable } from "@/app/(dashboard)/_components/Task/TaskTable";
import { Space, Task } from "@/app/server-actions/types";
import { useWorkspaceFormContext } from "@/context/FormProviders/WorkspaceFormProvider";
import { StatusBadge } from "@/app/(dashboard)/_components/Task/StatusBadge";
import ButtonIcon from "@/app/(dashboard)/ui/ButtonIcon";
import { Icons } from "@/icons/icons";
import { Button } from "@/components/Button";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { TaskStatus } from "@/app/(dashboard)/[id]/home/types";
import { BulkActionToolbar } from "@/app/(dashboard)/_components/Task/BulkActionToolbar";
import { TagManagerModal } from "@/app/(dashboard)/_components/Task/TagManagerModal";
import { StatusManagerModal } from "@/app/(dashboard)/_components/Task/StatusManagerModal";
import { applyViewQuery } from "@/lib/views/viewState";
import { useViewControls } from "@/app/(dashboard)/_components/Views/ViewControls";
import { useCurrentAuthUser } from "@/hooks/useCurrentAuthUser";
import { createClient } from "@/lib/supabase/client";
import { useCustomValues } from "@/app/(dashboard)/_components/Views/useCustomValues";

export type NewTaskVisibility = {
  status: TaskStatus;
  newTaskVisibility: "top" | "bottom" | "none";
};

const List = () => {
  const { formData } = useWorkspaceFormContext();
  const { spaceId, listId } = useData();
  const { workspaceId } = useGetCurrentWorkspace();

  const { data: tasks = [] } = useTasksQuery(
    workspaceId as string,
    spaceId,
    listId
  );

  const [openedNewTask, setOpenedNewTask] = useState<NewTaskVisibility>({
    status: TaskStatus.todo,
    newTaskVisibility: "none",
  });

  const [visibleGroups, setVisibleGroups] = useState<TaskStatus[]>([]);
  const [visibleGroupsLoaded, setVisibleGroupsLoaded] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [tagManagerOpen, setTagManagerOpen] = useState(false);
  const [statusManagerOpen, setStatusManagerOpen] = useState(false);

  useEffect(() => {
    const saveVisibleGroup = localStorage.getItem("visibleGroups");
    setVisibleGroups(
      saveVisibleGroup
        ? (JSON.parse(saveVisibleGroup) as TaskStatus[])
        : [TaskStatus.inProgress, TaskStatus.todo]
    );
    setVisibleGroupsLoaded(true);
  }, []);

  useEffect(() => {
    if (visibleGroupsLoaded) {
      localStorage.setItem("visibleGroups", JSON.stringify(visibleGroups));
    }
  }, [visibleGroups, visibleGroupsLoaded]);

  useEffect(() => {
    // Clear stale selections when switching lists
    setSelectedTaskIds([]);
  }, [listId]);

  const handleVisibleGroups = (status: TaskStatus) => {
    if (visibleGroups.includes(status)) {
      setVisibleGroups(visibleGroups.filter((s) => s !== status));
    } else {
      setVisibleGroups([...visibleGroups, status]);
    }
  };

  const toggleSelectTask = (taskId: string) => {
    setSelectedTaskIds((prev) =>
      prev.includes(taskId)
        ? prev.filter((id) => id !== taskId)
        : [...prev, taskId]
    );
  };

  const toggleSelectGroup = (groupTasks: Task[]) => {
    const ids = groupTasks.map((t) => t.id).filter((id): id is string => Boolean(id));
    if (ids.length === 0) return;
    const allSelected = ids.every((id) => selectedTaskIds.includes(id));
    if (allSelected) {
      setSelectedTaskIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedTaskIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const applyFilters = (items: Task[], filtersState: Space["filtersState"]) => {
    return items.filter((task) => {
      if (
        filtersState?.searchQuery &&
        !task.taskName
          .toLowerCase()
          .includes(filtersState.searchQuery.toLowerCase()) &&
        !(task.customId || "")
          .toLowerCase()
          .includes(filtersState.searchQuery.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  };

  const controls = useViewControls();
  const { userId } = useCurrentAuthUser();
  const taskIds = tasks.map((task) => task.id).filter((id): id is string => Boolean(id));
  const customValues = useCustomValues(taskIds);
  const subtasks = useQuery({
    queryKey: ["listSubtasks", taskIds.join(",")],
    queryFn: async () => {
      if (taskIds.length === 0) return [];
      const supabase = createClient();
      const { data, error } = await supabase.from("subtasks").select("id, name, task_id").in("task_id", taskIds).is("deleted_at", null);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    enabled: taskIds.length > 0,
  });
  const subtaskMode = String(controls?.savedViews.find((view) => view.id === controls.selectedId)?.config.subtaskMode ?? "collapsed");
  const viewTasks = applyFilters(tasks, formData.filtersState).map((task) => ({
    ...task,
    assigneeIds: (task.assignees ?? []).map((assignee) => assignee.id).filter(Boolean),
    tagNames: (task.tags ?? []).map((tag) => tag.name),
    customValues: customValues.data?.[task.id || ""] ?? {},
  }));
  const filteredTasks = applyViewQuery(
    viewTasks,
    controls ?? {
      filter: { status: "", priority: "", search: "" },
      sortField: "position",
      sortDirection: "asc",
      groupBy: "status",
    },
    { userId: userId ?? undefined }
  );

  const tasksGroupedByStatus = {
    [TaskStatus.todo]: filteredTasks.filter(
      (task) => task.status === TaskStatus.todo
    ),
    [TaskStatus.inProgress]: filteredTasks.filter(
      (task) => task.status === TaskStatus.inProgress
    ),
    [TaskStatus.completed]: filteredTasks.filter(
      (task) => task.status === TaskStatus.completed
    ),
  };

  const tableOrder = formData.filtersState?.statuses?.includes(
    TaskStatus.completed
  )
    ? [TaskStatus.completed, TaskStatus.inProgress, TaskStatus.todo]
    : [TaskStatus.inProgress, TaskStatus.todo];

  return (
    <div data-testid="list-view" className="flex flex-col gap-4 p-5 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-cu-text-muted">
          <span>{filteredTasks.length} tasks</span>
          {selectedTaskIds.length > 0 && (
            <span className="rounded bg-cu-accent-soft px-2 py-0.5 font-medium text-cu-accent-text">
              {selectedTaskIds.length} selected
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTagManagerOpen(true)}
            className="inline-flex items-center gap-1 rounded-md border border-cu-border bg-cu-surface px-2.5 py-1 text-xs font-medium text-cu-text-secondary hover:bg-cu-hover hover:text-cu-text"
          >
            <Icons.TagIcon className="text-[12px]" />
            Tags
          </button>
          <button
            type="button"
            onClick={() => setStatusManagerOpen(true)}
            className="inline-flex items-center gap-1 rounded-md border border-cu-border bg-cu-surface px-2.5 py-1 text-xs font-medium text-cu-text-secondary hover:bg-cu-hover hover:text-cu-text"
          >
            <Icons.EmptyCircle className="text-[12px]" />
            Statuses
          </button>
        </div>
      </div>

      {tableOrder.map((status) => {
        const tasksInGroup = tasksGroupedByStatus[status];
        if (tasksInGroup.length === 0 && status !== TaskStatus.todo)
          return null;

        const isGroupVisible = visibleGroups.includes(status);

        return (
          <div key={status}>
            <div className="flex flex-row items-center gap-3 text-cu-text-secondary">
              <ButtonIcon
                icon={
                  isGroupVisible ? (
                    <Icons.IoMdArrowDropdown />
                  ) : (
                    <Icons.IoMdArrowDropright />
                  )
                }
                onClick={() => handleVisibleGroups(status)}
                className="flex items-center justify-center w-5 h-5 hover:bg-cu-hover rounded"
              />
              <StatusBadge taskStatus={status} />
              <p className="text-xs font-semibold">{tasksInGroup.length}</p>
              {openedNewTask.newTaskVisibility !== "top" && (
                <Button
                  color="gray"
                  className="px-0.5 gap-[8px] rounded-md text-xs font-semibold hover:bg-cu-hover border-transparent"
                  onClick={() =>
                    setOpenedNewTask({
                      status: status,
                      newTaskVisibility: "top",
                    })
                  }
                >
                  <div className="flex flex-row items-center gap-1 text-cu-text-secondary">
                    <Icons.PlusIco size={14} />
                    Add Task
                  </div>
                </Button>
              )}
            </div>
            {isGroupVisible && (
              <>
                <TaskTable
                  tasks={tasksInGroup}
                  status={status}
                  openedNewTask={openedNewTask}
                  setOpenedNewTask={setOpenedNewTask}
                  selectedTaskIds={selectedTaskIds}
                  onToggleSelectTask={toggleSelectTask}
                  onToggleSelectAll={() => toggleSelectGroup(tasksInGroup)}
                />
                {tasksInGroup.map((task) => {
                  const children = (subtasks.data ?? []).filter((row) => String(row.task_id) === task.id);
                  if (children.length === 0 || subtaskMode === "separate") return null;
                  if (subtaskMode === "expanded") {
                    return children.map((child) => (
                      <p key={String(child.id)} data-testid="subtask-row" className="py-1 pl-8 text-xs text-cu-text-secondary">{String(child.name)}</p>
                    ));
                  }
                  return <p key={task.id} data-testid="subtask-collapsed" className="py-1 pl-8 text-[10px] text-cu-text-muted">{children.length} subtasks</p>;
                })}
              </>
            )}
          </div>
        );
      })}

      {subtaskMode === "separate"
        ? (subtasks.data ?? []).map((child) => (
          <p key={String(child.id)} data-testid="subtask-separate" className="text-xs text-cu-text">{String(child.name)}</p>
        ))
        : null}
      {workspaceId && (
        <>
          <BulkActionToolbar
            workspaceId={workspaceId}
            selectedTaskIds={selectedTaskIds}
            onClearSelection={() => setSelectedTaskIds([])}
          />
          <TagManagerModal
            open={tagManagerOpen}
            workspaceId={workspaceId}
            onClose={() => setTagManagerOpen(false)}
          />
          <StatusManagerModal
            open={statusManagerOpen}
            workspaceId={workspaceId}
            listId={listId}
            onClose={() => setStatusManagerOpen(false)}
          />
        </>
      )}
    </div>
  );
};

export default List;
