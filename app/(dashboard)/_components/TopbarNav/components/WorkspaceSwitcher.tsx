"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Icons } from "@/icons/icons";
import { useUser } from "@/context/DataProvider/UserDataProvider";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { useGetWorkspaceById } from "@/hooks/useGetWorkspaceById";
import { useGetWorkspacesForUser } from "@/hooks/useGetWorkspacesForUser";
import { useChangeUserActiveWorkspace } from "@/hooks/useChangeUserActiveWorkspace";
import useUserAssociation from "@/hooks/useUserAssociation";
import { createWorkspace } from "@/app/server-actions/workspace/createWorkspace";
import { friendlyErrorMessage } from "@/lib/supabase/auth";

export default function WorkspaceSwitcher() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { userId } = useUser();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";

  const { data: currentWorkspace } = useGetWorkspaceById(workspaceId);
  const { data: allWorkspaces = [] } = useGetWorkspacesForUser(userId);
  const { mutate: switchWorkspace, isPending: isSwitching } =
    useChangeUserActiveWorkspace();
  const { userAssociation } = useUserAssociation();

  const [menuOpen, setMenuOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [wsName, setWsName] = useState("");
  const [wsDesc, setWsDesc] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const initial =
    currentWorkspace?.name?.trim().charAt(0).toUpperCase() || "W";
  const isAdmin = userAssociation?.role === "Admin";

  const handleSelectWorkspace = (targetWorkspaceId: string) => {
    setMenuOpen(false);
    if (!targetWorkspaceId || targetWorkspaceId === workspaceId) return;
    switchWorkspace(
      { userId, newActiveWorkspaceId: targetWorkspaceId },
      {
        onSuccess: () => {
          localStorage.removeItem("spaceId");
          localStorage.removeItem("listId");
          router.push(`/${targetWorkspaceId}/home`);
        },
      }
    );
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError("");
    const trimmed = wsName.trim();
    if (!trimmed) {
      setCreateError("Workspace name is required.");
      return;
    }
    setCreating(true);
    try {
      const created = await createWorkspace(trimmed, wsDesc.trim());
      await queryClient.invalidateQueries({ queryKey: ["userWorkspaces"] });
      setCreateOpen(false);
      setWsName("");
      setWsDesc("");
      switchWorkspace(
        { userId, newActiveWorkspaceId: created.id },
        {
          onSuccess: () => {
            localStorage.removeItem("spaceId");
            localStorage.removeItem("listId");
            router.push(`/${created.id}/home`);
          },
        }
      );
    } catch (err) {
      setCreateError(friendlyErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <div className="relative min-w-0" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-label="Switch workspace"
          className="flex items-center gap-1.5 h-7 pl-1 pr-2 rounded-lg bg-white/10 hover:bg-white/15 text-cu-topbar-text transition-colors min-w-0 max-w-[140px] sm:max-w-[200px]"
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-[11px] font-bold text-white">
            {initial}
          </span>
          <span className="hidden sm:inline truncate text-[12px] font-semibold">
            {currentWorkspace?.name || "Workspace"}
          </span>
          <Icons.ArrowDownIcon className="text-[12px] shrink-0 text-cu-topbar-muted" />
        </button>

        {menuOpen && (
          <div className="absolute left-0 top-full mt-2 w-72 max-w-[calc(100vw-24px)] rounded-xl border border-cu-border bg-cu-elevated text-cu-text shadow-2xl z-50 overflow-hidden">
            <div className="p-3.5 border-b border-cu-border">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-sm font-bold text-white">
                  {initial}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-cu-text">
                    {currentWorkspace?.name || "Workspace"}
                  </p>
                  <p className="text-[11px] text-cu-text-muted">
                    {userAssociation?.role || "Member"}
                  </p>
                </div>
              </div>
              {workspaceId && (
                <div className="mt-3 flex gap-2">
                  <Link
                    href={`/${workspaceId}/setting/profile`}
                    onClick={() => setMenuOpen(false)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-cu-border bg-cu-surface py-1.5 text-xs font-medium text-cu-text hover:bg-cu-hover transition-colors"
                  >
                    <Icons.SettingsIcon className="text-[13px] text-cu-text-secondary" />
                    Settings
                  </Link>
                  {isAdmin && (
                    <Link
                      href={`/${workspaceId}/setting/users`}
                      onClick={() => setMenuOpen(false)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-cu-border bg-cu-surface py-1.5 text-xs font-medium text-cu-text hover:bg-cu-hover transition-colors"
                    >
                      <Icons.PeopleIcon className="text-[13px] text-cu-text-secondary" />
                      People
                    </Link>
                  )}
                </div>
              )}
            </div>

            <div className="p-2">
              <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-cu-text-muted">
                Your Workspaces
              </p>
              <div className="max-h-44 overflow-y-auto custom-scrollbar space-y-0.5">
                {allWorkspaces.map((ws) => {
                  const isCurrent = ws.id === workspaceId;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      disabled={isSwitching}
                      onClick={() => handleSelectWorkspace(ws.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                        isCurrent
                          ? "bg-cu-accent-soft text-cu-accent-text font-medium"
                          : "hover:bg-cu-hover text-cu-text"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-emerald-600/90 text-[10px] font-bold text-white">
                          {ws.name.trim().charAt(0).toUpperCase() || "W"}
                        </span>
                        <span className="truncate text-xs">{ws.name}</span>
                      </div>
                      {isCurrent && (
                        <Icons.Check className="text-[12px] shrink-0 text-cu-accent" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-cu-border p-2">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setCreateOpen(true);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-cu-border bg-cu-surface py-1.5 text-xs font-medium text-cu-text hover:bg-cu-hover transition-colors"
              >
                <Icons.PlusIcon className="text-[14px]" />
                New Workspace
              </button>
            </div>
          </div>
        )}
      </div>

      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setCreateOpen(false)}
        >
          <form
            onSubmit={handleCreateWorkspace}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-cu-border bg-cu-elevated p-5 text-cu-text shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Create Workspace</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-md p-1 text-cu-text-muted hover:bg-cu-hover"
              >
                <Icons.CloseIcon className="text-[15px]" />
              </button>
            </div>
            <div className="space-y-1">
              <label
                htmlFor="new-workspace-name"
                className="block text-xs font-medium text-cu-text-secondary"
              >
                Workspace Name
              </label>
              <input
                id="new-workspace-name"
                type="text"
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                placeholder="Engineering Team"
                className="w-full rounded-lg border border-cu-border bg-cu-page px-3 py-2 text-sm text-cu-text focus:border-cu-accent focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="new-workspace-desc"
                className="block text-xs font-medium text-cu-text-secondary"
              >
                Description (optional)
              </label>
              <input
                id="new-workspace-desc"
                type="text"
                value={wsDesc}
                onChange={(e) => setWsDesc(e.target.value)}
                placeholder="Workspace purpose"
                className="w-full rounded-lg border border-cu-border bg-cu-page px-3 py-2 text-sm text-cu-text focus:border-cu-accent focus:outline-none"
              />
            </div>
            {createError && (
              <p className="text-xs text-red-500">{createError}</p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg border border-cu-border px-3 py-1.5 text-xs font-medium text-cu-text-secondary hover:bg-cu-hover"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-cu-accent px-4 py-1.5 text-xs font-semibold text-white hover:bg-cu-accent-hover disabled:opacity-60"
              >
                {creating ? "Creating..." : "Create"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
