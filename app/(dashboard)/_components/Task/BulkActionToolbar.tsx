"use client";

import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Icons } from "@/icons/icons";
import type { List, User } from "@/app/server-actions/types";
import { TaskPriority, TaskStatus } from "@/app/(dashboard)/[id]/home/types";
import { bulkUpdateTasks } from "@/lib/supabase/taskLifecycle";
import { useWorkspaceHierarchy } from "@/hooks/useWorkspaceHierarchy";
import getUsersAssignedToWorkspace from "@/app/server-actions/user/getUsersAssignedToWorkspace";
import { relativeDateFromOffset } from "@/lib/dateHelpers";

interface BulkActionToolbarProps {
  workspaceId: string;
  selectedTaskIds: string[];
  onClearSelection: () => void;
}

export function BulkActionToolbar({
  workspaceId,
  selectedTaskIds,
  onClearSelection,
}: BulkActionToolbarProps) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [openMenu, setOpenMenu] = useState<
    "status" | "priority" | "assignee" | "date" | "move" | null
  >(null);

  const { data: hierarchy } = useWorkspaceHierarchy(workspaceId);
  const { data: members = [] } = useQuery<User[]>({
    queryKey: ["users", workspaceId],
    queryFn: () => getUsersAssignedToWorkspace(workspaceId),
    enabled: Boolean(workspaceId) && selectedTaskIds.length > 0,
  });

  if (selectedTaskIds.length === 0) return null;

  const lists: List[] = hierarchy?.lists ?? [];

  const applyBulk = async (
    action: Parameters<typeof bulkUpdateTasks>[1]
  ) => {
    setBusy(true);
    setOpenMenu(null);
    try {
      await bulkUpdateTasks(selectedTaskIds, action);
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      onClearSelection();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Bulk task actions"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-24px)]"
    >
      <div className="relative flex flex-wrap items-center gap-1.5 sm:gap-2 rounded-xl border border-cu-border-strong bg-cu-rail text-cu-rail-text px-3 py-2 shadow-2xl text-xs font-sans">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-cu-accent px-2 py-1 font-semibold text-white">
          {selectedTaskIds.length} selected
        </span>

        {/* Status */}
        <div className="relative">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setOpenMenu(openMenu === "status" ? null : "status")
            }
            className="rounded-md px-2.5 py-1 hover:bg-cu-rail-hover transition-colors"
          >
            Status
          </button>
          {openMenu === "status" && (
            <div className="absolute bottom-full left-0 mb-2 w-40 rounded-lg border border-cu-border bg-cu-elevated text-cu-text p-1 shadow-xl">
              {Object.values(TaskStatus).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() =>
                    void applyBulk({ status: st, statusLabel: st })
                  }
                  className="block w-full rounded px-2.5 py-1.5 text-left text-xs hover:bg-cu-hover"
                >
                  {st}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Priority */}
        <div className="relative">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setOpenMenu(openMenu === "priority" ? null : "priority")
            }
            className="rounded-md px-2.5 py-1 hover:bg-cu-rail-hover transition-colors"
          >
            Priority
          </button>
          {openMenu === "priority" && (
            <div className="absolute bottom-full left-0 mb-2 w-36 rounded-lg border border-cu-border bg-cu-elevated text-cu-text p-1 shadow-xl">
              {[
                TaskPriority.urgent,
                TaskPriority.high,
                TaskPriority.normal,
                TaskPriority.low,
                TaskPriority.none,
              ].map((pr) => (
                <button
                  key={pr || "none"}
                  type="button"
                  onClick={() => void applyBulk({ priority: pr })}
                  className="block w-full rounded px-2.5 py-1.5 text-left text-xs hover:bg-cu-hover"
                >
                  {pr || "Clear priority"}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Assignee */}
        <div className="relative">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setOpenMenu(openMenu === "assignee" ? null : "assignee")
            }
            className="rounded-md px-2.5 py-1 hover:bg-cu-rail-hover transition-colors"
          >
            Assignee
          </button>
          {openMenu === "assignee" && (
            <div className="absolute bottom-full left-0 mb-2 w-48 max-h-48 overflow-y-auto rounded-lg border border-cu-border bg-cu-elevated text-cu-text p-1 shadow-xl">
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void applyBulk({ addAssigneeId: m.id })}
                  className="block w-full truncate rounded px-2.5 py-1.5 text-left text-xs hover:bg-cu-hover"
                >
                  {m.signUpFullName || m.signUpEmail}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Due Date */}
        <div className="relative">
          <button
            type="button"
            disabled={busy}
            onClick={() => setOpenMenu(openMenu === "date" ? null : "date")}
            className="rounded-md px-2.5 py-1 hover:bg-cu-rail-hover transition-colors"
          >
            Dates
          </button>
          {openMenu === "date" && (
            <div className="absolute bottom-full left-0 mb-2 w-40 rounded-lg border border-cu-border bg-cu-elevated text-cu-text p-1 shadow-xl">
              <button
                type="button"
                onClick={() =>
                  void applyBulk({ dueDate: relativeDateFromOffset(0) })
                }
                className="block w-full rounded px-2.5 py-1.5 text-left text-xs hover:bg-cu-hover"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() =>
                  void applyBulk({ dueDate: relativeDateFromOffset(1) })
                }
                className="block w-full rounded px-2.5 py-1.5 text-left text-xs hover:bg-cu-hover"
              >
                Tomorrow
              </button>
              <button
                type="button"
                onClick={() =>
                  void applyBulk({ dueDate: relativeDateFromOffset(7) })
                }
                className="block w-full rounded px-2.5 py-1.5 text-left text-xs hover:bg-cu-hover"
              >
                Next week
              </button>
              <button
                type="button"
                onClick={() => void applyBulk({ dueDate: null })}
                className="block w-full rounded px-2.5 py-1.5 text-left text-xs text-red-500 hover:bg-cu-hover"
              >
                Clear due date
              </button>
            </div>
          )}
        </div>

        {/* Move to List */}
        <div className="relative">
          <button
            type="button"
            disabled={busy}
            onClick={() => setOpenMenu(openMenu === "move" ? null : "move")}
            className="rounded-md px-2.5 py-1 hover:bg-cu-rail-hover transition-colors"
          >
            Move
          </button>
          {openMenu === "move" && (
            <div className="absolute bottom-full left-0 mb-2 w-48 max-h-48 overflow-y-auto rounded-lg border border-cu-border bg-cu-elevated text-cu-text p-1 shadow-xl">
              {lists.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => void applyBulk({ moveToListId: l.id })}
                  className="block w-full truncate rounded px-2.5 py-1.5 text-left text-xs hover:bg-cu-hover"
                >
                  {l.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void applyBulk({ archive: true })}
          className="rounded-md px-2.5 py-1 hover:bg-cu-rail-hover transition-colors"
        >
          Archive
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void applyBulk({ softDelete: true })}
          className="rounded-md px-2.5 py-1 text-red-400 hover:bg-red-500/20 transition-colors"
        >
          Trash
        </button>

        <button
          type="button"
          onClick={onClearSelection}
          aria-label="Clear selection"
          className="ml-1 rounded-md p-1 text-cu-rail-muted hover:text-white hover:bg-cu-rail-hover"
        >
          <Icons.CloseIcon className="text-[13px]" />
        </button>
      </div>
    </div>
  );
}
