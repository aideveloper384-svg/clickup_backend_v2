"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import Logo from "../../../img/logo.svg";
import { Icons } from "@/icons/icons";
import { IoMoonOutline, IoSunnyOutline } from "react-icons/io5";
import { RxHamburgerMenu } from "react-icons/rx";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { useTheme } from "@/context/ThemeProvider/ThemeProvider";
import SearchBar from "./components/SearchBar/SearchBar";
import TaskBar from "./components/TaskBar/TaskBar";
import UserProfilBar from "./components/UserProfilBar/UserProfilBar";
import ItemBar from "./components/ItemBar/ItemBar";
import WorkspaceSwitcher from "./components/WorkspaceSwitcher";

interface TopbarNavProps {
  onToggleSidebar?: () => void;
}

export default function TopbarNav({ onToggleSidebar }: TopbarNavProps) {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const { mode, toggleMode } = useTheme();

  return (
    <header className="h-10 shrink-0 bg-cu-topbar border-b border-cu-topbar-border px-2 sm:px-3 flex items-center justify-between gap-2 select-none z-40">
      <div className="flex items-center gap-2 min-w-0">
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Toggle sidebar"
            className="flex md:hidden h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/10 text-cu-topbar-text hover:bg-white/15 transition-colors"
          >
            <RxHamburgerMenu className="text-[15px]" />
          </button>
        )}

        <Link
          href={workspaceId ? `/${workspaceId}/home` : "/"}
          aria-label="ClickUp Home"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-white/10 transition-colors"
        >
          <Image src={Logo} alt="ClickUp Logo" height={16} />
        </Link>

        <WorkspaceSwitcher />
      </div>

      <SearchBar />

      <div className="flex items-center justify-end gap-1 shrink-0">
        <ItemBar />
        <div className="hidden sm:block h-4 w-px bg-white/20 mx-0.5" />
        <TaskBar />
        <button
          type="button"
          onClick={toggleMode}
          aria-label={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={mode === "dark" ? "Light mode" : "Dark mode"}
          className="hidden sm:flex h-7 w-7 items-center justify-center rounded-md text-cu-topbar-muted hover:bg-white/15 hover:text-cu-topbar-text transition-colors"
        >
          {mode === "dark" ? (
            <IoSunnyOutline className="text-[15px]" />
          ) : (
            <IoMoonOutline className="text-[15px]" />
          )}
        </button>
        <UserProfilBar />
      </div>
    </header>
  );
}
