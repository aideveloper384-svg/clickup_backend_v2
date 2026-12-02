"use client";

import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Icons } from "@/icons/icons";
import type { StatusGroup } from "@/app/server-actions/types";
import {
  createCustomStatus,
  DEFAULT_STATUS_OPTIONS,
  deleteCustomStatus,
  getCustomStatuses,
} from "@/lib/supabase/taskLifecycle";

interface StatusManagerModalProps {
  open: boolean;
  workspaceId: string;
  listId?: string;
  onClose: () => void;
}

export function StatusManagerModal({
  open,
  workspaceId,
  listId,
  onClose,
}: StatusManagerModalProps) {
  const [name, setName] = useState("");
  const [group, setGroup] = useState<StatusGroup>("active");
  const [color, setColor] = useState("#7b68ee");
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();

  const { data: customStatuses = [], refetch } = useQuery({
    queryKey: ["customStatuses", workspaceId, listId],
    queryFn: () => getCustomStatuses(workspaceId, listId),
    enabled: open && Boolean(workspaceId),
  });

  if (!open) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await createCustomStatus({
        workspaceId,
        listId: listId ?? null,
        name: name.trim(),
        statusGroup: group,
        color,
      });
      setName("");
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ["customStatuses"] }),
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-xl border border-cu-border bg-cu-elevated text-cu-text p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Custom Statuses & Groups</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-cu-text-muted hover:bg-cu-hover"
          >
            <Icons.CloseIcon className="text-[14px]" />
          </button>
        </div>

        <form onSubmit={handleAdd} className="space-y-2.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Status name (e.g. QA Review)..."
              className="flex-1 rounded-lg border border-cu-border bg-cu-page px-3 py-1.5 text-xs text-cu-text focus:border-cu-accent focus:outline-none"
            />
            <input
              type="color"
              aria-label="Status color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-8 w-9 rounded border border-cu-border bg-cu-page cursor-pointer"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <select
              aria-label="Status group"
              value={group}
              onChange={(e) => setGroup(e.target.value as StatusGroup)}
              className="flex-1 rounded-lg border border-cu-border bg-cu-page px-2.5 py-1.5 text-xs text-cu-text focus:border-cu-accent focus:outline-none"
            >
              <option value="open">Group: Open</option>
              <option value="active">Group: Active</option>
              <option value="done">Group: Done</option>
              <option value="closed">Group: Closed</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-cu-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-cu-accent-hover disabled:opacity-60"
            >
              Add Status
            </button>
          </div>
        </form>

        <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-cu-text-muted">
            Built-in Status Groups
          </p>
          {DEFAULT_STATUS_OPTIONS.map((st) => (
            <div
              key={st.name}
              className="flex items-center justify-between rounded-lg border border-cu-border bg-cu-surface px-3 py-1.5 text-xs"
            >
              <span className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: st.color }}
                />
                <span className="font-medium">{st.name}</span>
              </span>
              <span className="text-[10px] uppercase text-cu-text-muted">
                {st.statusGroup}
              </span>
            </div>
          ))}

          {customStatuses.length > 0 && (
            <>
              <p className="pt-2 text-[10px] font-semibold uppercase tracking-wider text-cu-text-muted">
                Custom Workspace / List Statuses
              </p>
              {customStatuses.map((cs) => (
                <div
                  key={cs.id}
                  className="flex items-center justify-between rounded-lg border border-cu-border bg-cu-page px-3 py-1.5 text-xs"
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: cs.color }}
                    />
                    <span className="font-medium">{cs.name}</span>
                    <span className="text-[10px] uppercase text-cu-text-muted">
                      ({cs.statusGroup})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteCustomStatus(cs.id);
                      await refetch();
                    }}
                    className="text-[11px] text-red-500 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
