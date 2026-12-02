"use client";

import SidebarContent from "./components/SidebarContent/SidebarContent";
import ResizeHandle from "./components/ResizeHandle";
import SidebarModal from "./components/SidebarModal/SidebarModal";
import { useSidebar } from "./components/useSidebar";
import UserProfile from "./components/UserProfile";

interface SidebarContainerProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function SidebarContainer({
  isOpen,
  onClose,
}: SidebarContainerProps) {
  const {
    isLoading,
    currentWorkspace,
    workspacesToSwitch,
    width,
    userInitial,
    isModalOpen,
    openModal,
    closeModal,
    toggleModal,
    handleMouseDown,
    shrinkSidebar,
  } = useSidebar(onClose);

  if (!isOpen) {
    return <SidebarModal isModalOpen={isModalOpen} closeModal={closeModal} />;
  }

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className="fixed inset-0 top-10 bg-black/40 z-30 md:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className="fixed md:relative top-10 md:top-0 left-0 bottom-0 md:bottom-auto z-40 md:z-20 flex items-stretch h-[calc(100vh-40px)] md:h-full shrink-0"
      >
        <aside
          aria-label="Workspace sidebar"
          style={{ width: `${width}px` }}
          className="h-full max-w-[calc(100vw-32px)] border-r border-cu-border bg-cu-surface text-cu-text group custom-scrollbar overflow-y-auto flex flex-col"
        >
          <UserProfile
            isLoading={isLoading}
            currentWorkspace={currentWorkspace ?? undefined}
            workspacesToSwitch={workspacesToSwitch}
            userInitial={userInitial}
            width={width}
            shrinkSidebar={shrinkSidebar}
          />
          <SidebarContent
            userInitial={userInitial}
            width={width}
            openModal={openModal}
            toggleModal={toggleModal}
            onNavigateMobile={onClose}
          />
        </aside>

        <div className="hidden md:flex">
          <ResizeHandle width={width} onMouseDown={handleMouseDown} />
        </div>
      </div>

      <SidebarModal isModalOpen={isModalOpen} closeModal={closeModal} />
    </>
  );
}
