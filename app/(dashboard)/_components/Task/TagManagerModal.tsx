"use client";

import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Icons } from "@/icons/icons";
import {
  createWorkspaceTag,
  deleteWorkspaceTag,
  getWorkspaceTags,
  updateWorkspaceTag,
} from "@/lib/supabase/taskLifecycle";

const TAG_PALETTE = [
  "#6366f1",
  "#ec4899",
  "#f59e0b",
  "#10b981",
  "#06b6d4",
  "#8b5cf6",
  "#ef4444",
  "#3b82f6",
];

interface TagManagerModalProps {
  open: boolean;
  workspaceId: string;
  onClose: () => void;
}

export function TagManagerModal({
  open,
  workspaceId,
  onClose,
}: TagManagerModalProps) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(TAG_PALETTE[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const queryClient = useQueryClient();

  const { data: tags = [], refetch } = useQuery({
    queryKey: ["workspaceTags", workspaceId],
    queryFn: () => getWorkspaceTags(workspaceId),
    enabled: open && Boolean(workspaceId),
  });

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError("");
    try {
      await createWorkspaceTag(workspaceId, name.trim(), color);
      setName("");
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create tag.");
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
          <h2 className="text-sm font-semibold">Workspace Tag Manager</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-cu-text-muted hover:bg-cu-hover"
          >
            <Icons.CloseIcon className="text-[14px]" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="space-y-2.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="New tag name..."
              maxLength={50}
              className="flex-1 rounded-lg border border-cu-border bg-cu-page px-3 py-1.5 text-xs text-cu-text focus:border-cu-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-cu-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-cu-accent-hover disabled:opacity-60"
            >
              Add Tag
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            {TAG_PALETTE.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setColor(hex)}
                className={`h-5 w-5 rounded-full ${
                  color === hex ? "ring-2 ring-offset-2 ring-cu-accent" : ""
                }`}
                style={{ backgroundColor: hex }}
                aria-label={`Select color ${hex}`}
              />
            ))}
          </div>
        </form>

        {error && <p className="text-xs text-red-500">{error}</p>}

        <div className="max-h-60 overflow-y-auto space-y-1.5 custom-scrollbar">
          {tags.length === 0 ? (
            <p className="py-4 text-center text-xs text-cu-text-muted">
              No workspace tags yet.
            </p>
          ) : (
            tags.map((tag) => (
              <div
                key={tag.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-cu-border bg-cu-page px-3 py-1.5"
              >
                <span
                  className="rounded px-2 py-0.5 text-xs font-medium"
                  style={{
                    color: tag.color,
                    backgroundColor: `${tag.color}22`,
                  }}
                >
                  {tag.name}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={async () => {
                      const next = window.prompt("Rename tag", tag.name);
                      if (next && next.trim()) {
                        await updateWorkspaceTag(tag.id, { name: next.trim() });
                        await refetch();
                      }
                    }}
                    className="rounded px-2 py-0.5 text-[11px] text-cu-text-secondary hover:bg-cu-hover"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteWorkspaceTag(tag.id);
                      await Promise.all([
                        refetch(),
                        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
                      ]);
                    }}
                    className="rounded px-2 py-0.5 text-[11px] text-red-500 hover:bg-red-500/10"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
