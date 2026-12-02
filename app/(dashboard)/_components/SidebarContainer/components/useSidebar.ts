import { useState, useEffect, useCallback, useMemo } from "react";
import { useUserProfile } from "@/hooks/useUserProfile";
import { useGetWorkspaceById } from "@/hooks/useGetWorkspaceById";
import { useParams } from "next/navigation";
import { Workspace } from "@/app/server-actions/types";
import { useGetWorkspacesForUser } from "@/hooks/useGetWorkspacesForUser";
import { useUser } from "@/context/DataProvider/UserDataProvider";
import { useQueryClient } from "@tanstack/react-query";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";

export function useSidebar(onCollapse?: () => void) {
  const [modalState, setModalState] = useState("none");
  const [width, setWidth] = useState(256);
  const [isResizing, setIsResizing] = useState(false);
  const [userInitial, setUserInitial] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { userData } = useUserProfile();
  const { userId } = useUser();
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";

  const {
    data: userWorkspaces,
    isLoading: isLoadingUserWorkspaces,
    isRefetching: isRefetchingUserWorkspaces,
  } = useGetWorkspacesForUser(userId);
  const {
    data: currentWorkspace,
    isLoading: isLoadingCurrentWorkspace,
    isRefetching: isRefetchingCurrentWorkspace,
  } = useGetWorkspaceById(workspaceId as Workspace["id"]);

  const queryClient = useQueryClient();

  useEffect(() => {
    if (workspaceId) {
      queryClient.invalidateQueries({ queryKey: ["userWorkspaces"] });
    }
  }, [workspaceId, queryClient]);

  const isLoading =
    isLoadingCurrentWorkspace ||
    isLoadingUserWorkspaces ||
    isRefetchingCurrentWorkspace ||
    isRefetchingUserWorkspaces;

  const workspacesToSwitch = userWorkspaces?.filter(
    (singleWorkspace) => singleWorkspace.id !== currentWorkspace?.id
  );

  const openModal = () => setIsModalOpen(true);
  const closeModal = () => setIsModalOpen(false);

  const fetchUserInitial = useCallback(() => {
    const userName = userData?.signUpFullName || "";
    const firstLetter = userName.trim().charAt(0).toUpperCase() || "U";
    setUserInitial(firstLetter);
  }, [userData]);

  useEffect(() => {
    if (userData) {
      fetchUserInitial();
    }
  }, [userData, fetchUserInitial]);

  const toggleModal = (modal: "none" | "menuFavorite" | "menuSpace") => {
    setModalState(modalState === modal ? "none" : modal);
  };

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (isResizing) {
        // Account for 52px AppRail on desktop
        const nextWidth = e.clientX - 52;
        if (nextWidth < 160) {
          setIsResizing(false);
          onCollapse?.();
        } else {
          setWidth(Math.min(Math.max(nextWidth, 210), 340));
        }
      }
    },
    [isResizing, onCollapse]
  );

  const handleMouseUp = useCallback(() => {
    setIsResizing(false);
  }, []);

  const handleMouseDown = () => {
    setIsResizing(true);
  };

  useEffect(() => {
    if (isResizing) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    } else {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    }

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isResizing, handleMouseMove, handleMouseUp]);

  const shrinkSidebar = () => {
    onCollapse?.();
  };

  return useMemo(() => {
    return {
      isLoading,
      currentWorkspace,
      workspacesToSwitch,
      modalState,
      width,
      userInitial,
      isModalOpen,
      openModal,
      closeModal,
      toggleModal,
      handleMouseDown,
      shrinkSidebar,
    };
  }, [
    currentWorkspace,
    isLoading,
    isModalOpen,
    modalState,
    userInitial,
    userWorkspaces,
    workspacesToSwitch,
    width,
  ]);
}
