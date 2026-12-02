"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Icons } from "@/icons/icons";
import SettingMenu from "@/app/(dashboard)/_components/SidebarContainer/components/SettingPreview/components/SettingMenu/SettingMenu";
import UsersManage from "@/app/(dashboard)/_components/UsersManage/UsersManage";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import useUserAssociation from "@/hooks/useUserAssociation";
import { PermissionDeniedState } from "@/app/(dashboard)/_components/ShellStates/PermissionDeniedState";

const SettingUsersPage = () => {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const { userAssociation, isLoading } = useUserAssociation();
  const isDenied =
    !isLoading && userAssociation && userAssociation.role === "Guest";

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
          href={workspaceId ? `/${workspaceId}/setting/profile` : "/"}
          className="text-xs font-medium text-cu-accent-text"
        >
          My Settings
        </Link>
      </div>
      <SettingMenu />
      <div className="flex-1 min-w-0 overflow-y-auto custom-scrollbar">
        {isDenied ? (
          <PermissionDeniedState
            title="Guest accounts cannot manage workspace people"
            description="Only workspace Admins and Members can view or manage workspace people."
            backHref={workspaceId ? `/${workspaceId}/home` : "/"}
          />
        ) : (
          <UsersManage />
        )}
      </div>
    </div>
  );
};

export default SettingUsersPage;
