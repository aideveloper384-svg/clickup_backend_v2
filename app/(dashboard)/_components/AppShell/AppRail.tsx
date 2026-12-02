"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { Icons } from "@/icons/icons";
import { FaChevronRight } from "react-icons/fa6";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";

interface AppRailProps {
  isSidebarOpen: boolean;
  onExpandSidebar: () => void;
}

export default function AppRail({
  isSidebarOpen,
  onExpandSidebar,
}: AppRailProps) {
  const pathname = usePathname();
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const base = workspaceId ? `/${workspaceId}` : "";
  const primaryItems = [
    {
      label: "Home",
      href: base ? `${base}/home` : "/",
      active: pathname.endsWith("/home"),
      icon: <Icons.HomeIcon className="text-[18px]" />,
    },
    {
      label: "Inbox",
      href: base ? `${base}/inbox` : "/",
      active: pathname.endsWith("/inbox"),
      icon: <Icons.InboxIcon className="text-[18px]" />,
    },
    {
      label: "Docs",
      href: base ? `${base}/docs` : "/",
      active: pathname.endsWith("/docs"),
      icon: <Icons.DocIcon className="text-[18px]" />,
    },
    {
      label: "Dashboards",
      href: base ? `${base}/dashboards` : "/",
      active: pathname.endsWith("/dashboards"),
      icon: <Icons.DashboardTopIcon className="text-[18px]" />,
    },
  ];

  const moreItems = [
    {
      label: "Whiteboards",
      href: base ? `${base}/whiteboards` : "/",
      icon: <Icons.WhiteboardIcon className="text-[18px] text-amber-400" />,
      bg: "bg-amber-500/15",
    },
    {
      label: "Pulse",
      href: base ? `${base}/pulse` : "/",
      icon: <Icons.SignalIcon className="text-[18px] text-emerald-400" />,
      bg: "bg-emerald-500/15",
    },
    {
      label: "Goals",
      href: base ? `${base}/goals` : "/",
      icon: <Icons.TrophyIcon className="text-[18px] text-yellow-400" />,
      bg: "bg-yellow-500/15",
    },
    {
      label: "Timesheets",
      href: base ? `${base}/timesheets` : "/",
      icon: <Icons.StopWatchIcon className="text-[18px] text-orange-400" />,
      bg: "bg-orange-500/15",
    },
    {
      label: "People",
      href: base ? `${base}/setting/users` : "/",
      icon: <Icons.PeopleIcon className="text-[18px] text-sky-400" />,
      bg: "bg-sky-500/15",
    },
    {
      label: "Settings",
      href: base ? `${base}/setting/profile` : "/",
      icon: <Icons.SettingsIcon className="text-[18px] text-purple-400" />,
      bg: "bg-purple-500/15",
    },
  ];

  return (
    <aside
      aria-label="App navigation rail"
      className="hidden md:flex w-[52px] shrink-0 flex-col items-center justify-between bg-cu-rail py-2.5 border-r border-white/10 select-none z-30"
    >
      <div className="flex flex-col items-center gap-1.5 w-full">
        {!isSidebarOpen && (
          <button
            type="button"
            onClick={onExpandSidebar}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="mb-1 flex h-8 w-8 items-center justify-center rounded-lg text-cu-rail-text hover:bg-cu-rail-hover transition-colors"
          >
            <FaChevronRight className="text-[13px]" />
          </button>
        )}

        {primaryItems.map((item) => (
          <Link
            key={item.label}
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            className="group flex flex-col items-center gap-0.5 w-full py-1"
          >
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-all ${
                item.active
                  ? "bg-cu-accent text-white shadow-sm"
                  : "text-cu-rail-muted group-hover:bg-cu-rail-hover group-hover:text-cu-rail-text"
              }`}
            >
              {item.icon}
            </span>
            <span
              className={`text-[10px] font-medium truncate max-w-[48px] ${
                item.active
                  ? "text-cu-rail-text"
                  : "text-cu-rail-muted group-hover:text-cu-rail-text"
              }`}
            >
              {item.label}
            </span>
          </Link>
        ))}

        <div className="relative w-full flex flex-col items-center" ref={moreRef}>
          <button
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            aria-expanded={moreOpen}
            className="group flex flex-col items-center gap-0.5 w-full py-1"
          >
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                moreOpen
                  ? "bg-cu-rail-hover text-cu-rail-text"
                  : "text-cu-rail-muted group-hover:bg-cu-rail-hover group-hover:text-cu-rail-text"
              }`}
            >
              <Icons.GridDotsIcon className="text-[18px]" />
            </span>
            <span className="text-[10px] font-medium text-cu-rail-muted group-hover:text-cu-rail-text">
              More
            </span>
          </button>

          {moreOpen && (
            <div className="absolute left-[56px] top-0 w-64 rounded-xl border border-cu-border bg-cu-elevated p-3 shadow-2xl z-50">
              <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-cu-text-muted">
                Workspace Hubs
              </p>
              <div className="grid grid-cols-3 gap-2">
                {moreItems.map((hub) => (
                  <Link
                    key={hub.label}
                    href={hub.href}
                    onClick={() => setMoreOpen(false)}
                    className="flex flex-col items-center gap-1.5 rounded-lg p-2 hover:bg-cu-hover transition-colors"
                  >
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-xl ${hub.bg}`}
                    >
                      {hub.icon}
                    </span>
                    <span className="text-[11px] font-medium text-cu-text truncate max-w-full">
                      {hub.label}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col items-center gap-1.5 w-full">
        <Link
          href={base ? `${base}/setting/users` : "/"}
          aria-current={pathname.includes("/setting/users") ? "page" : undefined}
          className="group flex flex-col items-center gap-0.5 w-full py-1"
        >
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              pathname.includes("/setting/users")
                ? "bg-cu-accent text-white"
                : "text-cu-rail-muted group-hover:bg-cu-rail-hover group-hover:text-cu-rail-text"
            }`}
          >
            <Icons.PeopleIcon className="text-[18px]" />
          </span>
          <span className="text-[10px] font-medium text-cu-rail-muted group-hover:text-cu-rail-text">
            People
          </span>
        </Link>

        <Link
          href={base ? `${base}/setting/profile` : "/"}
          aria-current={
            pathname.includes("/setting/profile") ? "page" : undefined
          }
          className="group flex flex-col items-center gap-0.5 w-full py-1"
        >
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              pathname.includes("/setting/profile")
                ? "bg-cu-accent text-white"
                : "text-cu-rail-muted group-hover:bg-cu-rail-hover group-hover:text-cu-rail-text"
            }`}
          >
            <Icons.SettingsIcon className="text-[18px]" />
          </span>
          <span className="text-[10px] font-medium text-cu-rail-muted group-hover:text-cu-rail-text">
            Settings
          </span>
        </Link>
      </div>
    </aside>
  );
}
