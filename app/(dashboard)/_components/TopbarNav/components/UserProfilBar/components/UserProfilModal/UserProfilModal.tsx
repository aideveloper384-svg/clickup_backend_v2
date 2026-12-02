"use client";

import React from "react";
import { useParams, useRouter } from "next/navigation";
import useFetchUserData from "./components/useFetchUserData";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import useLogoutHandler from "@/app/(auth)/login/_hooks/useLogoutHandler";
import {
  ACCENT_OPTIONS,
  useTheme,
} from "@/context/ThemeProvider/ThemeProvider";
import { Icons } from "@/icons/icons";

interface UserProfilModalProps {
  onClose?: () => void;
}

export default function UserProfilModal({ onClose }: UserProfilModalProps) {
  const { userInitial, fullName } = useFetchUserData();
  const params = useParams();
  const router = useRouter();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const { handleLogout } = useLogoutHandler();
  const { mode, setMode, accent, setAccent } = useTheme();

  return (
    <div className="font-sans">
      <div className="flex items-center gap-3 p-3.5 border-b border-cu-border">
        <div className="relative flex justify-center items-center w-9 h-9 shrink-0 bg-sky-500 rounded-full text-white text-sm font-bold">
          {userInitial || "U"}
          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 border-2 border-cu-elevated bg-emerald-500 rounded-full" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-cu-text">
            {fullName || "User"}
          </p>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
            Online
          </p>
        </div>
      </div>

      <div className="p-3 border-b border-cu-border space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-cu-text-muted">
            Appearance
          </span>
          <div className="inline-flex rounded-lg border border-cu-border bg-cu-surface p-0.5">
            <button
              type="button"
              onClick={() => setMode("light")}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                mode === "light"
                  ? "bg-cu-elevated text-cu-text shadow-sm"
                  : "text-cu-text-muted hover:text-cu-text"
              }`}
            >
              Light
            </button>
            <button
              type="button"
              onClick={() => setMode("dark")}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                mode === "dark"
                  ? "bg-cu-elevated text-cu-text shadow-sm"
                  : "text-cu-text-muted hover:text-cu-text"
              }`}
            >
              Dark
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5">
          {ACCENT_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              title={option.label}
              aria-label={`Accent ${option.label}`}
              onClick={() => setAccent(option.id)}
              className={`h-5 w-5 rounded-full transition-transform ${
                accent === option.id
                  ? "ring-2 ring-offset-2 ring-cu-accent ring-offset-cu-elevated scale-110"
                  : "hover:scale-105"
              }`}
              style={{ backgroundColor: option.swatch }}
            />
          ))}
        </div>
      </div>

      <div className="p-1.5 space-y-0.5">
        {workspaceId && (
          <button
            type="button"
            onClick={() => {
              onClose?.();
              router.push(`/${workspaceId}/setting/profile`);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-cu-text hover:bg-cu-hover transition-colors"
          >
            <Icons.SettingsIcon className="text-[14px] text-cu-text-secondary" />
            Settings
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onClose?.();
            handleLogout();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
        >
          <Icons.Logout className="text-[14px]" />
          Log out
        </button>
      </div>
    </div>
  );
}
