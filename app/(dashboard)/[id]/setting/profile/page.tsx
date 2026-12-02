"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Icons } from "@/icons/icons";
import SettingsPreview from "@/app/(dashboard)/_components/SidebarContainer/components/SettingPreview/SettingPreview";
import SettingMenu from "@/app/(dashboard)/_components/SidebarContainer/components/SettingPreview/components/SettingMenu/SettingMenu";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";

const SettingProfilePage = () => {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";

  return (
    <div className="flex flex-1 min-w-0 min-h-0 flex-col md:flex-row bg-cu-page">
      <div className="flex md:hidden items-center justify-between px-4 py-2 border-b border-cu-border bg-cu-surface">
        <Link
          href={workspaceId ? `/${workspaceId}/home` : "/"}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-cu-text"
        >
          <Icons.ArrowLeft className="text-[14px]" />
          Back to Workspace
        </Link>
        <Link
          href={workspaceId ? `/${workspaceId}/setting/users` : "/"}
          className="text-xs font-medium text-cu-accent-text"
        >
          People
        </Link>
      </div>
      <SettingMenu />
      <div className="flex-1 min-w-0 overflow-y-auto custom-scrollbar">
        <SettingsPreview />
      </div>
    </div>
  );
};

export default SettingProfilePage;
