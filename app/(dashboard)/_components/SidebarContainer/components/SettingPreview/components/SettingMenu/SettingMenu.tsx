import { Icons } from "@/icons/icons";
import useLogoutHandler from "@/app/(auth)/login/_hooks/useLogoutHandler";
import ButtonRender from "./components/ButtonRender";
import { useParams, useRouter } from "next/navigation";
import { useSidebar } from "../../../useSidebar";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";

export default function SettingMenu() {
  const { handleLogout } = useLogoutHandler();
  const router = useRouter();
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const { currentWorkspace } = useSidebar();

  return (
    <aside className="hidden md:flex flex-col w-[240px] shrink-0 bg-cu-surface border-r border-cu-border text-cu-text">
      <div className="flex justify-center items-center w-full h-12 px-2 border-b border-cu-border">
        <button
          type="button"
          className="flex w-full gap-2 h-8 items-center rounded-md hover:bg-cu-hover px-2.5 font-sans font-normal text-sm text-cu-text"
          onClick={() =>
            router.push(workspaceId ? `/${workspaceId}/home` : "/")
          }
        >
          <Icons.ArrowLeft className="text-[16px] text-cu-text-secondary stroke-2" />
          Back to Workspace
        </button>
      </div>
      <div className="px-4 pt-4 pb-1 font-sans text-[11px] uppercase font-semibold text-cu-text-muted truncate">
        {currentWorkspace?.name || "Workspace"}
      </div>
      <div className="flex flex-col flex-1 justify-between min-h-0 overflow-y-auto">
        <ButtonRender />
        <div className="flex justify-center items-center w-full h-12 px-2 border-t border-cu-border">
          <button
            type="button"
            className="flex w-full gap-2 h-8 items-center rounded-md hover:bg-cu-hover px-2.5 font-sans font-normal text-sm text-cu-text"
            onClick={handleLogout}
          >
            <Icons.Logout className="text-[16px] text-cu-text-secondary stroke-2" />
            Log out
          </button>
        </div>
      </div>
    </aside>
  );
}
