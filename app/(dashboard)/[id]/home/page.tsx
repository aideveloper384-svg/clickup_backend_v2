"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Icons } from "@/icons/icons";
import WidgetHeader from "../../_components/SubNavBar/WidgetHeader";
import HomeContentV2 from "@/app/HomeSpace/HomeContentV2";
import {
  ShellBreadcrumbs,
  WorkspaceBadgeIcon,
} from "../../_components/ShellStates/ShellBreadcrumbs";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { useGetWorkspaceById } from "@/hooks/useGetWorkspaceById";

const UserHomePage = () => {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const { data: workspace } = useGetWorkspaceById(workspaceId);

  return (
    <div className="flex flex-1 flex-col min-w-0 bg-cu-page">
      <WidgetHeader className="justify-between gap-2">
        <ShellBreadcrumbs
          items={[
            {
              label: workspace?.name || "Workspace",
              href: workspaceId ? `/${workspaceId}/home` : "/",
              icon: <WorkspaceBadgeIcon name={workspace?.name} />,
            },
            {
              label: "Home",
              icon: <Icons.HomeIcon className="text-[14px]" />,
            },
          ]}
        />
        {workspaceId && (
          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              href={`/${workspaceId}/setting/profile`}
              aria-label="Workspace settings"
              className="flex items-center justify-center h-8 w-8 rounded-md text-cu-text-secondary hover:bg-cu-hover hover:text-cu-text transition-colors"
            >
              <Icons.SettingsIcon className="text-base" />
            </Link>
          </div>
        )}
      </WidgetHeader>
      <div className="flex-1 min-w-0 overflow-y-auto custom-scrollbar">
        <HomeContentV2 />
      </div>
    </div>
  );
};

export default UserHomePage;
