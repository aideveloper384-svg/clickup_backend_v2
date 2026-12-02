"use client";

import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Icons } from "@/icons/icons";
import {
  hardDeleteFolder,
  hardDeleteList,
  listArchiveAndTrash,
  restoreFolder,
  restoreList,
  restoreSpace,
} from "@/lib/supabase/hierarchy";
import { restoreTask } from "@/lib/supabase/taskLifecycle";
import { deleteExistingSpace, deleteExistingTask } from "@/lib/supabase/data";
import { useInvalidateHierarchy } from "@/hooks/useWorkspaceHierarchy";

interface ArchiveTrashModalProps {
  open: boolean;
  workspaceId: string;
  onClose: () => void;
}

export function ArchiveTrashModal({
  open,
  workspaceId,
  onClose,
}: ArchiveTrashModalProps) {
  const [tab, setTab] = useState<"archived" | "trash">("archived");
  const [busyId, setBusyId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const invalidateHierarchy = useInvalidateHierarchy();

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["archiveTrash", workspaceId],
    queryFn: () => listArchiveAndTrash(workspaceId),
    enabled: open && Boolean(workspaceId),
  });

  if (!open) return null;

  const isTrash = tab === "trash";
  const matchTab = (item: { archivedAt?: string | null; deletedAt?: string | null }) =>
    isTrash ? Boolean(item.deletedAt) : Boolean(item.archivedAt) && !item.deletedAt;

  const spaces = (data?.spaces ?? []).filter(matchTab);
  const folders = (data?.folders ?? []).filter(matchTab);
  const lists = (data?.lists ?? []).filter(matchTab);
  const tasks = (data?.tasks ?? []).filter(matchTab);
  const total = spaces.length + folders.length + lists.length + tasks.length;

  const runAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
      await Promise.all([
        refetch(),
        invalidateHierarchy(workspaceId),
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
      ]);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl border border-cu-border bg-cu-elevated text-cu-text shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-cu-border">
          <div className="flex items-center gap-2">
            <Icons.Trash className="text-[16px] text-cu-text-secondary" />
            <h2 className="text-sm font-semibold">Archive & Trash</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Archive and Trash"
            className="rounded-md p-1 text-cu-text-muted hover:bg-cu-hover"
          >
            <Icons.CloseIcon className="text-[15px]" />
          </button>
        </div>

        <div className="flex items-center gap-2 px-5 py-2 border-b border-cu-border bg-cu-surface">
          <button
            type="button"
            onClick={() => setTab("archived")}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              tab === "archived"
                ? "bg-cu-accent text-white"
                : "text-cu-text-secondary hover:bg-cu-hover"
            }`}
          >
            Archived
          </button>
          <button
            type="button"
            onClick={() => setTab("trash")}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              tab === "trash"
                ? "bg-cu-accent text-white"
                : "text-cu-text-secondary hover:bg-cu-hover"
            }`}
          >
            Trash
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-2 custom-scrollbar">
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-11 rounded-lg bg-cu-hover animate-pulse"
                />
              ))}
            </div>
          ) : total === 0 ? (
            <div className="py-10 text-center text-xs text-cu-text-muted">
              No items in {tab === "trash" ? "Trash" : "Archive"}.
            </div>
          ) : (
            <>
              {spaces.map((space) => (
                <ArchiveRow
                  key={`space-${space.id}`}
                  kind="Space"
                  label={space.name}
                  busy={busyId === space.id}
                  isTrash={isTrash}
                  onRestore={() => runAction(space.id, () => restoreSpace(space.id))}
                  onDeleteForever={() =>
                    runAction(space.id, () => deleteExistingSpace(workspaceId, space.id))
                  }
                />
              ))}
              {folders.map((folder) => (
                <ArchiveRow
                  key={`folder-${folder.id}`}
                  kind="Folder"
                  label={folder.name}
                  busy={busyId === folder.id}
                  isTrash={isTrash}
                  onRestore={() => runAction(folder.id, () => restoreFolder(folder.id))}
                  onDeleteForever={() =>
                    runAction(folder.id, () => hardDeleteFolder(folder.id))
                  }
                />
              ))}
              {lists.map((list) => (
                <ArchiveRow
                  key={`list-${list.id}`}
                  kind="List"
                  label={list.name}
                  busy={busyId === list.id}
                  isTrash={isTrash}
                  onRestore={() => runAction(list.id, () => restoreList(list.id))}
                  onDeleteForever={() =>
                    runAction(list.id, () => hardDeleteList(list.id))
                  }
                />
              ))}
              {tasks.map((task) => (
                <ArchiveRow
                  key={`task-${task.id}`}
                  kind={task.customId || "Task"}
                  label={task.taskName}
                  busy={busyId === task.id}
                  isTrash={isTrash}
                  onRestore={() =>
                    runAction(task.id || "", () => restoreTask(task.id || ""))
                  }
                  onDeleteForever={() =>
                    runAction(task.id || "", () => deleteExistingTask(task.id || ""))
                  }
                />
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ArchiveRow({
  kind,
  label,
  busy,
  isTrash,
  onRestore,
  onDeleteForever,
}: {
  kind: string;
  label: string;
  busy: boolean;
  isTrash: boolean;
  onRestore: () => void;
  onDeleteForever: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-cu-border bg-cu-page px-3.5 py-2.5">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="shrink-0 rounded border border-cu-border bg-cu-surface px-1.5 py-0.5 text-[10px] font-semibold uppercase text-cu-text-muted">
          {kind}
        </span>
        <span className="truncate text-xs font-medium text-cu-text">
          {label}
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={busy}
          onClick={onRestore}
          className="rounded-md border border-cu-border bg-cu-surface px-2.5 py-1 text-[11px] font-medium text-cu-text hover:bg-cu-hover disabled:opacity-50"
        >
          Restore
        </button>
        {isTrash && (
          <button
            type="button"
            disabled={busy}
            onClick={onDeleteForever}
            className="rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            Delete
          </button>
        )}
      </div>
    </div>
  );
}
