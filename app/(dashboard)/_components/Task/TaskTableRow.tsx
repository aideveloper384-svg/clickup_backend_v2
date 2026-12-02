"use client";
import { Row } from "@tanstack/react-table";
import React, { useState } from "react";
import { Task } from "@/app/server-actions/types";
import { UserInitials } from "./UserInitials";
import { Icons } from "@/icons/icons";
import { EditAssignee } from "./EditAssignee";
import { useTaskFormContext } from "@/context/FormProviders/TaskFormProvider";
import { Priority } from "./PriorityIcon";
import { EditPriority } from "./EditPriority";
import { StatusIcon } from "./StatusIcon";
import { StatusBadge } from "./StatusBadge";
import { EditStatus } from "./EditStatus";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { persistTaskPlacement } from "@/lib/supabase/views";
import { useData } from "@/context/DataProvider/DataProvider";
import { formatMinutesLabel, formatRelativeDate } from "@/lib/dateHelpers";
import { HiOutlineLockClosed } from "react-icons/hi2";

type TaskTableRowProps = {
  row: Row<Task>;
  isSelected?: boolean;
  onToggleSelect?: () => void;
};

export type TaskRowEditableCell =
  | "assignee"
  | "priority"
  | "status-left"
  | "status-right"
  | "";

export const TaskTableRow = ({
  row,
  isSelected = false,
  onToggleSelect,
}: TaskTableRowProps) => {
  const [taskRowEditableCell, setTaskRowEditableCell] =
    useState<TaskRowEditableCell>("");
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(row.original.taskName);
  const queryClient = useQueryClient();
  const { setFormData } = useTaskFormContext();
  const router = useRouter();
  const handlePushToTaskPage = (taskId: string) => {
    router.push(`/t/${taskId}`);
  };
  const { setTaskId } = useData();

  const provideTaskId = (taskId: string | undefined) => {
    if (taskId) {
      setTaskId(taskId);
    }
  };

  const due = formatRelativeDate(row.original.dueDate);
  const est = formatMinutesLabel(row.original.timeEstimateMinutes);
  const tags = row.original.tags ?? [];

  return (
    <tr
      key={row.id}
      className={`table-row group transition-colors ${
        isSelected ? "bg-cu-accent-soft/50" : "hover:bg-cu-hover/60"
      }`}
      onClick={() => setFormData(row.original)}
    >
      {/* Keep td[0] as the status click cell so inline status edits and E2E selectors work */}
      <td
        className="border-b border-cu-border px-1.5 py-1.5 cursor-pointer"
        onClick={(e) => {
          e.stopPropagation();
          setFormData(row.original);
          setTaskRowEditableCell("status-left");
        }}
      >
        <div className="flex items-center justify-center gap-1.5">
          {onToggleSelect && (
            <input
              type="checkbox"
              aria-label={`Select task ${row.original.taskName}`}
              checked={isSelected}
              onClick={(e) => e.stopPropagation()}
              onChange={onToggleSelect}
              className={`h-3.5 w-3.5 rounded border-cu-border accent-cu-accent cursor-pointer ${
                isSelected ? "opacity-100" : "opacity-40 group-hover:opacity-100"
              }`}
            />
          )}
          <div className="relative hover:bg-cu-hover h-6 w-6 flex items-center justify-center rounded-md">
            <StatusIcon taskStatus={row.original.status} />
            {taskRowEditableCell === "status-left" && (
              <EditStatus setTaskRowEditableCell={setTaskRowEditableCell} />
            )}
          </div>
        </div>
      </td>

      <td
        className="text-sm min-w-56 text-cu-text font-medium border-b border-cu-border px-2 py-1.5 cursor-pointer hover:text-cu-accent-text"
        onClick={() => {
          if (row.original.id) {
            handlePushToTaskPage(row.original.id);
          }
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          {row.original.customId && (
            <span className="shrink-0 rounded bg-cu-surface border border-cu-border px-1.5 py-0.5 text-[10px] font-mono text-cu-text-muted">
              {row.original.customId}
            </span>
          )}
          {row.original.isPrivate && (
            <HiOutlineLockClosed
              title="Private task"
              className="text-[12px] text-amber-500 shrink-0"
            />
          )}
          {row.original.recurrenceRule && row.original.recurrenceRule !== "none" && (
            <span className="shrink-0 rounded bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-500">
              ↻ {row.original.recurrenceRule}
            </span>
          )}
          {renaming ? (
            <input
              data-testid="list-rename-input"
              aria-label={`Rename ${row.original.taskName}`}
              value={renameDraft}
              className="h-7 rounded border border-cu-border px-1 text-sm"
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => setRenameDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") (event.target as HTMLInputElement).blur();
              }}
              onBlur={() => {
                const next = renameDraft.trim();
                setRenaming(false);
                if (!row.original.id || !next || next === row.original.taskName) return;
                void persistTaskPlacement(row.original.id, { taskName: next }).then(() =>
                  queryClient.invalidateQueries({ queryKey: ["tasks"] })
                );
              }}
            />
          ) : (
            <span className="font-semibold">{row.original.taskName}</span>
          )}
          <button
            type="button"
            data-testid="list-rename"
            aria-label={`Rename ${row.original.taskName}`}
            className="rounded border border-cu-border px-1 text-[10px] font-medium text-cu-text-secondary"
            onClick={(event) => {
              event.stopPropagation();
              setRenameDraft(row.original.taskName);
              setRenaming(true);
            }}
          >
            Rename
          </button>
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag.id}
              className="rounded px-1.5 py-0.5 text-[10px] font-medium"
              style={{
                color: tag.color,
                backgroundColor: `${tag.color}22`,
              }}
            >
              {tag.name}
            </span>
          ))}
        </div>
      </td>

      <td
        className="relative border-b border-cu-border px-2 py-1.5 hover:outline hover:outline-1 hover:outline-cu-border-strong hover:rounded cursor-pointer"
        key={`assignees-${row.original.id}`}
        onClick={() => {
          setTaskRowEditableCell("assignee");
          provideTaskId(row.original.id);
        }}
      >
        <div className="flex flex-row" key={`user-initials-${row.original.id}`}>
          {row.original.assignees && row.original.assignees?.length > 0 ? (
            row.original.assignees.map((singleAssignee) => (
              <UserInitials key={singleAssignee.id} user={singleAssignee} />
            ))
          ) : (
            <Icons.HiOutlineUserAdd color="gray" size={16} />
          )}
          {taskRowEditableCell === "assignee" && (
            <div className="absolute top-10 z-10">
              <EditAssignee setTaskRowEditableCell={setTaskRowEditableCell} />
            </div>
          )}
        </div>
      </td>

      <td className="border-b border-cu-border px-2 py-1.5 text-xs">
        <span
          className={
            due.tone === "overdue"
              ? "font-semibold text-red-500"
              : due.tone === "today"
                ? "font-semibold text-amber-600 dark:text-amber-400"
                : "text-cu-text-secondary"
          }
        >
          {due.label}
        </span>
      </td>

      <td className="border-b border-cu-border px-2 py-1.5 text-xs text-cu-text-secondary">
        {est}
      </td>

      <td
        className="border-b border-cu-border px-2 py-1.5 hover:outline hover:outline-1 hover:outline-cu-border-strong hover:rounded cursor-pointer text-left text-sm"
        onClick={() => setTaskRowEditableCell("priority")}
      >
        <div className="flex flex-row items-center gap-2 w-24">
          <Priority taskPriority={row.original.priority} />
          <p className="text-cu-text text-xs capitalize">
            {row.original.priority}
          </p>
        </div>
        {taskRowEditableCell === "priority" && (
          <EditPriority setTaskRowEditableCell={setTaskRowEditableCell} />
        )}
      </td>

      <td
        className="relative border-b border-cu-border px-2 py-1.5 hover:outline hover:outline-1 hover:outline-cu-border-strong hover:rounded cursor-pointer text-left text-sm"
        onClick={() => setTaskRowEditableCell("status-right")}
      >
        <StatusBadge
          taskStatus={row.original.status}
          customLabel={row.original.statusLabel}
        />
        {taskRowEditableCell === "status-right" && (
          <EditStatus setTaskRowEditableCell={setTaskRowEditableCell} />
        )}
      </td>
    </tr>
  );
};
