"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ModalTabName, NewModalProps } from "../../type";
import { Icons } from "@/icons/icons";
import Task from "./components/Task/Task";
import ReminderForm from "./ReminderForm";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";

export default function ItemModal({ onClose, defaultTab }: NewModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTabName>(defaultTab);
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";

  const tabs: Array<{ name: ModalTabName; implemented: boolean; hubPath?: string }> = [
    { name: "Task", implemented: true },
    { name: "Doc", implemented: false, hubPath: "docs" },
    { name: "Reminder", implemented: true },
    { name: "Chat", implemented: false },
    { name: "Whiteboard", implemented: false, hubPath: "whiteboards" },
    { name: "Dashboard", implemented: false, hubPath: "dashboards" },
  ];

  const tabClasses = (tabName: ModalTabName) =>
    `flex items-center font-sans font-medium h-11 text-xs sm:text-sm whitespace-nowrap border-b-2 transition-colors ${
      activeTab === tabName
        ? "text-cu-text border-cu-accent cursor-default"
        : "text-cu-text-muted border-transparent hover:text-cu-text"
    }`;

  const currentTab = tabs.find((tab) => tab.name === activeTab);

  return (
    <div className="flex flex-col w-full">
      <div className="flex items-center justify-between gap-2 px-4 sm:px-6 border-b border-cu-border">
        <div className="flex items-center gap-4 sm:gap-5 overflow-x-auto">
          {tabs.map(({ name }) => (
            <button
              key={name}
              type="button"
              className={tabClasses(name)}
              onClick={() => setActiveTab(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Close modal"
          className="flex justify-center items-center p-1.5 rounded-lg text-cu-text-muted hover:bg-cu-hover hover:text-cu-text shrink-0"
          onClick={onClose}
        >
          <Icons.CloseIcon className="text-[16px]" />
        </button>
      </div>

      {activeTab === "Task" ? (
        <Task onCreated={onClose} />
      ) : activeTab === "Reminder" ? (
        <ReminderForm workspaceId={workspaceId} onCreated={onClose} />
      ) : (
        <div className="p-6 text-center space-y-3">
          <span className="inline-block rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
            Not Yet Implemented
          </span>
          <h3 className="text-sm font-semibold text-cu-text">
            Create {activeTab} is not yet implemented
          </h3>
          <p className="text-xs text-cu-text-secondary max-w-md mx-auto">
            This creation flow requires dedicated database tables and RLS policies
            before it can persist {activeTab.toLowerCase()} records safely.
          </p>
          {currentTab?.hubPath && workspaceId && (
            <div>
              <Link
                href={`/${workspaceId}/${currentTab.hubPath}`}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-cu-accent-text hover:underline"
              >
                Open {activeTab}s status page
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
