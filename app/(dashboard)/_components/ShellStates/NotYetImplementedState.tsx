"use client";

import React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Icons } from "@/icons/icons";
import WidgetHeader from "../SubNavBar/WidgetHeader";
import { ShellBreadcrumbs, WorkspaceBadgeIcon } from "./ShellBreadcrumbs";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { useGetWorkspaceById } from "@/hooks/useGetWorkspaceById";

interface NotYetImplementedStateProps {
  hubName: string;
  description: string;
  icon: React.ReactNode;
  tierLabel?: string;
  requiredCapabilities?: string[];
}

export function NotYetImplementedState({
  hubName,
  description,
  icon,
  tierLabel = "Planned Hub",
  requiredCapabilities = [],
}: NotYetImplementedStateProps) {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const { data: workspace } = useGetWorkspaceById(workspaceId);

  const homeHref = workspaceId ? `/${workspaceId}/home` : "/";

  return (
    <div className="flex flex-1 flex-col min-w-0 bg-cu-page font-sans">
      <WidgetHeader className="justify-between gap-2">
        <ShellBreadcrumbs
          items={[
            {
              label: workspace?.name || "Workspace",
              href: homeHref,
              icon: <WorkspaceBadgeIcon name={workspace?.name} />,
            },
            {
              label: hubName,
              icon: <span className="text-cu-text-secondary">{icon}</span>,
            },
          ]}
        />
        <span className="shrink-0 rounded-full border border-cu-border bg-cu-surface px-2.5 py-0.5 text-[11px] font-medium text-cu-text-secondary">
          Not Yet Implemented
        </span>
      </WidgetHeader>

      <div className="flex flex-1 items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-lg rounded-2xl border border-cu-border bg-cu-elevated p-6 sm:p-8 shadow-sm">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-cu-accent-soft text-cu-accent-text text-xl">
              {icon}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-semibold text-cu-text">{hubName}</h1>
                <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Not Yet Implemented
                </span>
                <span className="rounded-md border border-cu-border px-2 py-0.5 text-[11px] text-cu-text-muted">
                  {tierLabel}
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-cu-text-secondary">
                {description}
              </p>
            </div>
          </div>

          {requiredCapabilities.length > 0 && (
            <div className="mt-5 rounded-xl border border-cu-border bg-cu-surface p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-cu-text-muted">
                Required Backend Scope
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-cu-text-secondary">
                {requiredCapabilities.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 rounded-full bg-cu-accent shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href={homeHref}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cu-accent px-4 py-2 text-xs font-semibold text-white hover:bg-cu-accent-hover transition-colors"
            >
              <Icons.HomeIcon className="text-[14px]" />
              Return to Home
            </Link>
            {workspaceId && (
              <Link
                href={`/${workspaceId}/setting/profile`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cu-border bg-cu-page px-3.5 py-2 text-xs font-medium text-cu-text hover:bg-cu-hover transition-colors"
              >
                <Icons.SettingsIcon className="text-[14px] text-cu-text-secondary" />
                Workspace Settings
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
