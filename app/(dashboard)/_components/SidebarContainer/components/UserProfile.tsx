"use client";

import { Icons } from "@/icons/icons";
import { useEffect, useRef, useState } from "react";
import { ChangeWorkspace } from "./ChangeWorkspace";
import { Workspace } from "@/app/server-actions/types";
import Skeleton from "react-loading-skeleton";
import { WorkspaceWithMembers } from "@/hooks/useGetWorkspacesForUser";

interface UserProfileProps {
  isLoading: boolean;
  currentWorkspace: Workspace | undefined;
  workspacesToSwitch: WorkspaceWithMembers[] | undefined;
  userInitial: string;
  width: number;
  shrinkSidebar: () => void;
}

const UserProfile: React.FC<UserProfileProps> = ({
  isLoading,
  currentWorkspace,
  workspacesToSwitch,
  userInitial,
  shrinkSidebar,
}) => {
  const [modalIsOpen, setModalIsOpen] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        modalRef.current &&
        !modalRef.current.contains(event.target as Node)
      ) {
        setModalIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  return (
    <div className="relative flex justify-between items-center gap-1 px-2.5 py-2 border-b border-cu-border shrink-0">
      <button
        type="button"
        className="flex items-center gap-2 rounded-lg hover:bg-cu-hover h-8 px-1.5 flex-1 min-w-0 transition-colors"
        onClick={() => setModalIsOpen((prev) => !prev)}
      >
        <div className="flex justify-center items-center w-6 h-6 shrink-0 bg-emerald-600 rounded-md text-white text-xs font-sans font-bold">
          {currentWorkspace?.name?.trim().charAt(0).toUpperCase() || userInitial || "W"}
        </div>

        <div className="flex-1 min-w-0 text-left">
          <span className="block text-cu-text text-sm font-semibold truncate font-sans">
            {isLoading || !currentWorkspace ? (
              <Skeleton width={110} height={14} borderRadius={4} />
            ) : (
              currentWorkspace.name
            )}
          </span>
        </div>

        <Icons.ArrowDownIcon className="text-[13px] shrink-0 text-cu-text-muted" />
      </button>

      <button
        type="button"
        onClick={shrinkSidebar}
        title="Collapse sidebar"
        aria-label="Collapse sidebar"
        className="flex shrink-0 justify-center items-center hover:bg-cu-hover text-cu-text-muted hover:text-cu-text rounded-md h-7 w-7 transition-colors"
      >
        <Icons.ArrowLeft className="text-[15px]" />
      </button>

      {modalIsOpen && workspacesToSwitch && currentWorkspace && (
        <div className="absolute left-2.5 top-full mt-1.5 z-50 flex">
          <div
            ref={modalRef}
            className="bg-cu-elevated text-cu-text w-[240px] border border-cu-border rounded-xl shadow-2xl flex flex-col overflow-hidden"
          >
            <ChangeWorkspace
              workspacesToSwitch={workspacesToSwitch}
              currentWorkspace={currentWorkspace}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default UserProfile;
