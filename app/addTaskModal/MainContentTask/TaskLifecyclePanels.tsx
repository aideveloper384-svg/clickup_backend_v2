"use client";

import React, { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTaskById } from "@/hooks/useTaskById";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { useWorkspaceHierarchy } from "@/hooks/useWorkspaceHierarchy";
import getUsersAssignedToWorkspace from "@/app/server-actions/user/getUsersAssignedToWorkspace";
import {
  addChecklistItem,
  addTagToTask,
  applyChecklistTemplate,
  archiveTask,
  computeTimeEstimateRollup,
  createChecklist,
  createNestedSubtask,
  createWorkspaceTag,
  deleteChecklist,
  deleteChecklistItem,
  deleteNestedSubtask,
  duplicateTask,
  getChecklistTemplates,
  getNestedSubtasks,
  getTagsForTask,
  getTaskChecklists,
  getTaskLinkedListIds,
  getTaskWatchers,
  getWorkspaceTags,
  linkTaskToList,
  mergeTasks,
  moveTask,
  removeTagFromTask,
  restoreTask,
  saveChecklistTemplate,
  softDeleteTask,
  toggleChecklistItem,
  toggleTaskWatcher,
  unlinkTaskFromList,
  updateNestedSubtask,
  updateTaskExtendedFields,
} from "@/lib/supabase/taskLifecycle";
import type { SubtaskNode, User } from "@/app/server-actions/types";
import { TaskStatus } from "@/app/(dashboard)/[id]/home/types";
import {
  formatMinutesLabel,
  formatRelativeDate,
  relativeDateFromOffset,
} from "@/lib/dateHelpers";
import { Icons } from "@/icons/icons";

export default function TaskLifecyclePanels() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const taskId = String(params?.taskId ?? "");
  const { workspaceId } = useGetCurrentWorkspace();
  const { data: task } = useTaskById(taskId);
  const { data: hierarchy } = useWorkspaceHierarchy(workspaceId || "");

  const { data: members = [] } = useQuery<User[]>({
    queryKey: ["users", workspaceId],
    queryFn: () => getUsersAssignedToWorkspace(workspaceId || ""),
    enabled: Boolean(workspaceId),
  });
  const { data: taskTags = [], refetch: refetchTaskTags } = useQuery({
    queryKey: ["taskTags", taskId],
    queryFn: () => getTagsForTask(taskId),
    enabled: Boolean(taskId),
  });
  const { data: workspaceTags = [], refetch: refetchWorkspaceTags } = useQuery({
    queryKey: ["workspaceTags", workspaceId],
    queryFn: () => getWorkspaceTags(workspaceId || ""),
    enabled: Boolean(workspaceId),
  });
  const { data: watchers = [], refetch: refetchWatchers } = useQuery({
    queryKey: ["taskWatchers", taskId, workspaceId],
    queryFn: () => getTaskWatchers(taskId, workspaceId || ""),
    enabled: Boolean(taskId && workspaceId),
  });
  const { data: checklists = [], refetch: refetchChecklists } = useQuery({
    queryKey: ["taskChecklists", taskId],
    queryFn: () => getTaskChecklists(taskId),
    enabled: Boolean(taskId),
  });
  const { data: templates = [], refetch: refetchTemplates } = useQuery({
    queryKey: ["checklistTemplates", workspaceId],
    queryFn: () => getChecklistTemplates(workspaceId || ""),
    enabled: Boolean(workspaceId),
  });
  const { data: subtasks = [], refetch: refetchSubtasks } = useQuery({
    queryKey: ["nestedSubtasks", taskId],
    queryFn: () => getNestedSubtasks(taskId),
    enabled: Boolean(taskId),
  });
  const { data: linkedListIds = [], refetch: refetchLinkedLists } = useQuery({
    queryKey: ["taskLinkedLists", taskId],
    queryFn: () => getTaskLinkedListIds(taskId),
    enabled: Boolean(taskId),
  });

  const [newTagName, setNewTagName] = useState("");
  const [newSubtaskName, setNewSubtaskName] = useState("");
  const [replyParentSubtaskId, setReplyParentSubtaskId] = useState<string | null>(
    null
  );
  const [childSubtaskDraft, setChildSubtaskDraft] = useState("");
  const [newChecklistName, setNewChecklistName] = useState("");
  const [checklistItemDrafts, setChecklistItemDrafts] = useState<
    Record<string, string>
  >({});
  const [selectedMoveListId, setSelectedMoveListId] = useState("");
  const [selectedLinkListId, setSelectedLinkListId] = useState("");
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  if (!taskId || !task) return null;

  const lists = hierarchy?.lists ?? [];
  const rollup = computeTimeEstimateRollup(task.timeEstimateMinutes, subtasks);
  const dueRel = formatRelativeDate(task.dueDate);

  const refreshTask = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["task", taskId] }),
      queryClient.invalidateQueries({ queryKey: ["tasks"] }),
    ]);
  };

  const renderSubtaskTree = (
    parentId: string | null,
    depth: number
  ): React.ReactNode => {
    const branch = subtasks.filter(
      (s) => (s.parentSubtaskId ?? null) === parentId
    );
    if (branch.length === 0) return null;

    return branch.map((st: SubtaskNode) => {
      const isDone = st.subTaskStatus === "completed" || st.subTaskStatus === TaskStatus.completed;
      return (
        <div
          key={st.id}
          style={{ marginLeft: `${depth * 18}px` }}
          className="space-y-1"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cu-border bg-cu-surface px-3 py-1.5 text-xs">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <input
                type="checkbox"
                checked={isDone}
                onChange={async () => {
                  await updateNestedSubtask(st.id, {
                    status: isDone ? TaskStatus.todo : TaskStatus.completed,
                  });
                  await refetchSubtasks();
                }}
                aria-label={`Toggle subtask ${st.subTaskName}`}
              />
              <span
                className={`truncate font-medium ${
                  isDone ? "line-through text-cu-text-muted" : "text-cu-text"
                }`}
              >
                {st.subTaskName}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                type="number"
                min={0}
                defaultValue={st.timeEstimateMinutes ?? ""}
                placeholder="Est (m)"
                aria-label={`Estimate minutes for ${st.subTaskName}`}
                onBlur={async (e) => {
                  const val = e.target.value.trim();
                  await updateNestedSubtask(st.id, {
                    timeEstimateMinutes: val ? Number(val) : null,
                  });
                  await refetchSubtasks();
                }}
                className="w-16 rounded border border-cu-border bg-cu-page px-1.5 py-0.5 text-[11px] text-cu-text"
              />
              <button
                type="button"
                onClick={() => {
                  setReplyParentSubtaskId(
                    replyParentSubtaskId === st.id ? null : st.id
                  );
                  setChildSubtaskDraft("");
                }}
                className="rounded px-1.5 py-0.5 text-[11px] text-cu-accent-text hover:bg-cu-hover"
              >
                + Nested
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteNestedSubtask(st.id);
                  await refetchSubtasks();
                }}
                className="text-[11px] text-red-500 hover:underline"
              >
                Delete
              </button>
            </div>
          </div>

          {replyParentSubtaskId === st.id && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!childSubtaskDraft.trim()) return;
                await createNestedSubtask({
                  taskId,
                  parentSubtaskId: st.id,
                  name: childSubtaskDraft.trim(),
                });
                setReplyParentSubtaskId(null);
                setChildSubtaskDraft("");
                await refetchSubtasks();
              }}
              style={{ marginLeft: `${(depth + 1) * 18}px` }}
              className="flex gap-2"
            >
              <input
                autoFocus
                type="text"
                value={childSubtaskDraft}
                onChange={(e) => setChildSubtaskDraft(e.target.value)}
                placeholder="Nested subtask name..."
                className="flex-1 rounded-md border border-cu-accent bg-cu-page px-2.5 py-1 text-xs text-cu-text focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-md bg-cu-accent px-2.5 py-1 text-xs font-semibold text-white"
              >
                Add
              </button>
            </form>
          )}

          {renderSubtaskTree(st.id, depth + 1)}
        </div>
      );
    });
  };

  return (
    <div className="space-y-6 pb-8 font-sans text-cu-text">
      {/* Task Actions & Lifecycle Controls */}
      <div className="rounded-xl border border-cu-border bg-cu-surface p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {task.customId && (
              <span className="rounded-md border border-cu-border bg-cu-page px-2 py-0.5 text-xs font-mono font-semibold text-cu-text">
                {task.customId}
              </span>
            )}
            <label className="inline-flex items-center gap-1.5 rounded-md border border-cu-border bg-cu-page px-2.5 py-1 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(task.isPrivate)}
                onChange={async (e) => {
                  await updateTaskExtendedFields(taskId, {
                    isPrivate: e.target.checked,
                  });
                  await refreshTask();
                }}
              />
              <span>Private</span>
            </label>
            <select
              aria-label="Task recurrence"
              value={task.recurrenceRule || ""}
              onChange={async (e) => {
                await updateTaskExtendedFields(taskId, {
                  recurrenceRule: e.target.value,
                });
                await refreshTask();
              }}
              className="rounded-md border border-cu-border bg-cu-page px-2 py-1 text-xs text-cu-text"
            >
              <option value="">No repeat</option>
              <option value="daily">Repeat Daily</option>
              <option value="weekly">Repeat Weekly</option>
              <option value="monthly">Repeat Monthly</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={async () => {
                const copy = await duplicateTask(taskId);
                await refreshTask();
                if (copy.id) router.push(`/t/${copy.id}`);
              }}
              className="rounded-md border border-cu-border bg-cu-page px-2.5 py-1 text-xs font-medium hover:bg-cu-hover"
            >
              Duplicate
            </button>
            {task.archivedAt || task.deletedAt ? (
              <button
                type="button"
                onClick={async () => {
                  await restoreTask(taskId);
                  await refreshTask();
                  setActionMessage("Task restored.");
                }}
                className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
              >
                Restore
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    await archiveTask(taskId);
                    await refreshTask();
                    setActionMessage("Task archived.");
                  }}
                  className="rounded-md border border-cu-border bg-cu-page px-2.5 py-1 text-xs font-medium hover:bg-cu-hover"
                >
                  Archive
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await softDeleteTask(taskId);
                    await refreshTask();
                    setActionMessage("Task moved to Trash.");
                  }}
                  className="rounded-md border border-red-300 bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/20"
                >
                  Trash
                </button>
              </>
            )}
          </div>
        </div>

        {/* Move / Copy / Merge row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-cu-border">
          <div className="flex gap-1">
            <select
              aria-label="Move or copy target list"
              value={selectedMoveListId}
              onChange={(e) => setSelectedMoveListId(e.target.value)}
              className="flex-1 min-w-0 rounded-md border border-cu-border bg-cu-page px-2 py-1 text-xs"
            >
              <option value="">Target list...</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!selectedMoveListId}
              onClick={async () => {
                await moveTask(taskId, selectedMoveListId);
                await refreshTask();
                setActionMessage("Task moved.");
              }}
              className="rounded-md border border-cu-border bg-cu-page px-2 py-1 text-xs hover:bg-cu-hover disabled:opacity-40"
            >
              Move
            </button>
            <button
              type="button"
              disabled={!selectedMoveListId}
              onClick={async () => {
                const copied = await duplicateTask(taskId, selectedMoveListId);
                await refreshTask();
                setActionMessage(`Copied as ${copied.customId || "new task"}.`);
              }}
              className="rounded-md border border-cu-border bg-cu-page px-2 py-1 text-xs hover:bg-cu-hover disabled:opacity-40"
            >
              Copy
            </button>
          </div>

          <div className="flex gap-1 sm:col-span-2">
            <input
              type="text"
              value={mergeTargetId}
              onChange={(e) => setMergeTargetId(e.target.value)}
              placeholder="Merge into Task UUID..."
              className="flex-1 min-w-0 rounded-md border border-cu-border bg-cu-page px-2 py-1 text-xs"
            />
            <button
              type="button"
              disabled={!mergeTargetId.trim()}
              onClick={async () => {
                await mergeTasks(taskId, mergeTargetId.trim());
                await refreshTask();
                router.push(`/t/${mergeTargetId.trim()}`);
              }}
              className="rounded-md border border-cu-border bg-cu-page px-2.5 py-1 text-xs hover:bg-cu-hover disabled:opacity-40"
            >
              Merge into Task
            </button>
          </div>
        </div>
        {actionMessage && (
          <p className="text-xs text-emerald-600 dark:text-emerald-400">
            {actionMessage}
          </p>
        )}
      </div>

      {/* Dates, Durations & Time Estimate Rollups */}
      <div className="rounded-xl border border-cu-border bg-cu-page p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-cu-text-muted">
            Dates, Durations & Time Estimate Rollup
          </h3>
          <span className="text-xs font-medium text-cu-text-secondary">
            Total Rollup:{" "}
            <strong className="text-cu-text">
              {formatMinutesLabel(rollup.totalMinutes)}
            </strong>{" "}
            ({formatMinutesLabel(rollup.ownMinutes)} task +{" "}
            {formatMinutesLabel(rollup.subtaskMinutes)} subtasks)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-cu-text-muted mb-1">
              Start Date
            </label>
            <input
              type="date"
              value={
                task.startDate
                  ? new Date(task.startDate).toISOString().slice(0, 10)
                  : ""
              }
              onChange={async (e) => {
                await updateTaskExtendedFields(taskId, {
                  startDate: e.target.value
                    ? new Date(`${e.target.value}T09:00:00`)
                    : null,
                });
                await refreshTask();
              }}
              className="w-full rounded-md border border-cu-border bg-cu-surface px-2 py-1"
            />
          </div>

          <div>
            <label className="block text-[11px] text-cu-text-muted mb-1">
              Due Date ({dueRel.label})
            </label>
            <input
              type="date"
              value={
                task.dueDate
                  ? new Date(task.dueDate).toISOString().slice(0, 10)
                  : ""
              }
              onChange={async (e) => {
                await updateTaskExtendedFields(taskId, {
                  dueDate: e.target.value
                    ? new Date(`${e.target.value}T17:00:00`)
                    : null,
                });
                await refreshTask();
              }}
              className="w-full rounded-md border border-cu-border bg-cu-surface px-2 py-1"
            />
          </div>

          <div>
            <label className="block text-[11px] text-cu-text-muted mb-1">
              Time Estimate (min)
            </label>
            <input
              type="number"
              min={0}
              defaultValue={task.timeEstimateMinutes ?? ""}
              onBlur={async (e) => {
                const v = e.target.value.trim();
                await updateTaskExtendedFields(taskId, {
                  timeEstimateMinutes: v ? Number(v) : null,
                });
                await refreshTask();
              }}
              placeholder="e.g. 90"
              className="w-full rounded-md border border-cu-border bg-cu-surface px-2 py-1"
            />
          </div>

          <div>
            <label className="block text-[11px] text-cu-text-muted mb-1">
              Duration (min)
            </label>
            <input
              type="number"
              min={0}
              defaultValue={task.durationMinutes ?? ""}
              onBlur={async (e) => {
                const v = e.target.value.trim();
                await updateTaskExtendedFields(taskId, {
                  durationMinutes: v ? Number(v) : null,
                });
                await refreshTask();
              }}
              placeholder="e.g. 60"
              className="w-full rounded-md border border-cu-border bg-cu-surface px-2 py-1"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-cu-text-muted">Quick due:</span>
          {[
            { label: "Today", days: 0 },
            { label: "Tomorrow", days: 1 },
            { label: "+3d", days: 3 },
            { label: "+1w", days: 7 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={async () => {
                await updateTaskExtendedFields(taskId, {
                  dueDate: relativeDateFromOffset(preset.days),
                });
                await refreshTask();
              }}
              className="rounded border border-cu-border bg-cu-surface px-2 py-0.5 hover:bg-cu-hover"
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            onClick={async () => {
              await updateTaskExtendedFields(taskId, { dueDate: null });
              await refreshTask();
            }}
            className="rounded border border-cu-border px-2 py-0.5 text-red-500 hover:bg-red-500/10"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Tags & Watchers */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-cu-border bg-cu-page p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-cu-text-muted">
            Tags
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {taskTags.map((tag) => (
              <span
                key={tag.id}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium"
                style={{
                  color: tag.color,
                  backgroundColor: `${tag.color}22`,
                }}
              >
                {tag.name}
                <button
                  type="button"
                  onClick={async () => {
                    await removeTagFromTask(taskId, tag.id);
                    await Promise.all([refetchTaskTags(), refreshTask()]);
                  }}
                  aria-label={`Remove tag ${tag.name}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newTagName.trim() || !workspaceId) return;
              const tag = await createWorkspaceTag(workspaceId, newTagName.trim());
              await addTagToTask(taskId, tag.id);
              setNewTagName("");
              await Promise.all([
                refetchTaskTags(),
                refetchWorkspaceTags(),
                refreshTask(),
              ]);
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              placeholder="Add tag..."
              className="flex-1 rounded-md border border-cu-border bg-cu-surface px-2.5 py-1 text-xs"
            />
            <button
              type="submit"
              className="rounded-md bg-cu-accent px-2.5 py-1 text-xs font-semibold text-white"
            >
              Add
            </button>
          </form>
          {workspaceTags.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {workspaceTags
                .filter((wt) => !taskTags.some((tt) => tt.id === wt.id))
                .slice(0, 6)
                .map((wt) => (
                  <button
                    key={wt.id}
                    type="button"
                    onClick={async () => {
                      await addTagToTask(taskId, wt.id);
                      await Promise.all([refetchTaskTags(), refreshTask()]);
                    }}
                    className="rounded border border-cu-border px-1.5 py-0.5 text-[10px] text-cu-text-secondary hover:bg-cu-hover"
                  >
                    + {wt.name}
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-cu-border bg-cu-page p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-cu-text-muted">
            Watchers ({watchers.length})
          </h3>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
            {members.map((m) => {
              const isWatching = watchers.some((w) => w.id === m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={async () => {
                    await toggleTaskWatcher(taskId, m.id, !isWatching);
                    await refetchWatchers();
                  }}
                  className={`rounded-full px-2.5 py-1 text-xs border transition-colors ${
                    isWatching
                      ? "border-cu-accent bg-cu-accent-soft text-cu-accent-text font-medium"
                      : "border-cu-border bg-cu-surface text-cu-text-secondary hover:bg-cu-hover"
                  }`}
                >
                  {isWatching ? "👁 " : "+ "}
                  {m.signUpFullName || m.signUpEmail}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tasks in Multiple Lists (TIML) */}
      <div className="rounded-xl border border-cu-border bg-cu-page p-4 space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-cu-text-muted">
          Lists (Tasks in Multiple Lists)
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {linkedListIds.map((lid) => {
            const listObj = lists.find((l) => l.id === lid);
            const isHome = task.listId === lid;
            return (
              <span
                key={lid}
                className="inline-flex items-center gap-1.5 rounded-md border border-cu-border bg-cu-surface px-2.5 py-1 text-xs"
              >
                <span>{listObj?.name || lid}</span>
                {isHome ? (
                  <span className="text-[10px] text-cu-accent-text font-semibold">
                    Home
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      await unlinkTaskFromList(taskId, lid);
                      await Promise.all([refetchLinkedLists(), refreshTask()]);
                    }}
                    className="text-cu-text-muted hover:text-red-500"
                  >
                    ×
                  </button>
                )}
              </span>
            );
          })}
        </div>
        <div className="flex gap-2">
          <select
            aria-label="Add task to secondary list"
            value={selectedLinkListId}
            onChange={(e) => setSelectedLinkListId(e.target.value)}
            className="flex-1 max-w-xs rounded-md border border-cu-border bg-cu-surface px-2.5 py-1 text-xs"
          >
            <option value="">Add to another list...</option>
            {lists
              .filter((l) => !linkedListIds.includes(l.id))
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
          </select>
          <button
            type="button"
            disabled={!selectedLinkListId}
            onClick={async () => {
              await linkTaskToList(taskId, selectedLinkListId);
              setSelectedLinkListId("");
              await Promise.all([refetchLinkedLists(), refreshTask()]);
            }}
            className="rounded-md bg-cu-accent px-3 py-1 text-xs font-semibold text-white disabled:opacity-40"
          >
            Link List
          </button>
        </div>
      </div>

      {/* Nested Subtasks Tree */}
      <div className="rounded-xl border border-cu-border bg-cu-page p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-cu-text-muted">
            Subtasks ({subtasks.length})
          </h3>
        </div>
        <div className="space-y-1.5">{renderSubtaskTree(null, 0)}</div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newSubtaskName.trim()) return;
            try {
              await createNestedSubtask({
                taskId,
                name: newSubtaskName.trim(),
              });
              setNewSubtaskName("");
              await refetchSubtasks();
            } catch (err) {
              console.error("Subtask create error:", err);
              setActionMessage(
                err instanceof Error ? err.message : "Could not create subtask."
              );
            }
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={newSubtaskName}
            onChange={(e) => setNewSubtaskName(e.target.value)}
            placeholder="Add subtask..."
            className="flex-1 rounded-md border border-cu-border bg-cu-surface px-3 py-1.5 text-xs focus:border-cu-accent focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-md bg-cu-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-cu-accent-hover"
          >
            Add Subtask
          </button>
        </form>
      </div>

      {/* Checklists & Checklist Templates */}
      <div className="rounded-xl border border-cu-border bg-cu-page p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-cu-text-muted">
            Checklists ({checklists.length})
          </h3>
          {templates.length > 0 && (
            <select
              aria-label="Apply checklist template"
              defaultValue=""
              onChange={async (e) => {
                const tplId = e.target.value;
                e.target.value = "";
                if (!tplId) return;
                await applyChecklistTemplate(taskId, tplId);
                await refetchChecklists();
              }}
              className="rounded-md border border-cu-border bg-cu-surface px-2 py-1 text-xs"
            >
              <option value="">Apply template...</option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name} ({tpl.items.length})
                </option>
              ))}
            </select>
          )}
        </div>

        {checklists.map((cl) => {
          const resolvedCount = cl.items.filter((i) => i.isResolved).length;
          return (
            <div
              key={cl.id}
              className="rounded-lg border border-cu-border bg-cu-surface p-3 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Icons.Check className="text-[12px] text-cu-accent" />
                  <span>{cl.name}</span>
                  <span className="text-[11px] font-normal text-cu-text-muted">
                    {resolvedCount}/{cl.items.length}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  {workspaceId && cl.items.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await saveChecklistTemplate(
                          workspaceId,
                          cl.name,
                          cl.items.map((i) => i.content)
                        );
                        await refetchTemplates();
                        setActionMessage(`Saved template "${cl.name}".`);
                      }}
                      className="text-cu-accent-text hover:underline"
                    >
                      Save as Template
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteChecklist(cl.id);
                      await refetchChecklists();
                    }}
                    className="text-red-500 hover:underline"
                  >
                    Delete
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                {cl.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded bg-cu-page px-2.5 py-1 text-xs"
                  >
                    <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.isResolved}
                        onChange={async () => {
                          await toggleChecklistItem(item.id, !item.isResolved);
                          await refetchChecklists();
                        }}
                      />
                      <span
                        className={`truncate ${
                          item.isResolved
                            ? "line-through text-cu-text-muted"
                            : "text-cu-text"
                        }`}
                      >
                        {item.content}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteChecklistItem(item.id);
                        await refetchChecklists();
                      }}
                      className="text-cu-text-muted hover:text-red-500"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const val = (checklistItemDrafts[cl.id] || "").trim();
                  if (!val) return;
                  await addChecklistItem(cl.id, val);
                  setChecklistItemDrafts((prev) => ({ ...prev, [cl.id]: "" }));
                  await refetchChecklists();
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={checklistItemDrafts[cl.id] || ""}
                  onChange={(e) =>
                    setChecklistItemDrafts((prev) => ({
                      ...prev,
                      [cl.id]: e.target.value,
                    }))
                  }
                  placeholder="Add checklist item..."
                  className="flex-1 rounded border border-cu-border bg-cu-page px-2.5 py-1 text-xs"
                />
                <button
                  type="submit"
                  className="rounded border border-cu-border bg-cu-page px-2.5 py-1 text-xs hover:bg-cu-hover"
                >
                  Add
                </button>
              </form>
            </div>
          );
        })}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newChecklistName.trim()) return;
            await createChecklist(taskId, newChecklistName.trim());
            setNewChecklistName("");
            await refetchChecklists();
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={newChecklistName}
            onChange={(e) => setNewChecklistName(e.target.value)}
            placeholder="New checklist name..."
            className="flex-1 rounded-md border border-cu-border bg-cu-surface px-3 py-1.5 text-xs focus:border-cu-accent focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-md bg-cu-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-cu-accent-hover"
          >
            Create Checklist
          </button>
        </form>
      </div>
    </div>
  );
}
