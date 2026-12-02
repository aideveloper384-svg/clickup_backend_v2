"use client";

import React, { useCallback, useState } from "react";
import { useRouter, usePathname, useParams } from "next/navigation";
import { Icons } from "@/icons/icons";
import { FaStar } from "react-icons/fa";
import buttons from "./components/buttons";
import Button from "./components/Button";
import SpaceButtons from "../WorkspaceButtons/SpaceButtons";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import {
  useFavoritesQuery,
  useInvalidateHierarchy,
  useRecentsQuery,
  useSidebarSectionsQuery,
  useWorkspaceHierarchy,
} from "@/hooks/useWorkspaceHierarchy";
import {
  createSidebarSection,
  deleteSidebarSection,
  removeFromSidebarSection,
  updateSidebarSection,
} from "@/lib/supabase/hierarchy";
import { ArchiveTrashModal } from "../ArchiveTrashModal";

interface SidebarContentProps {
  userInitial: string;
  width: number;
  openModal: () => void;
  toggleModal: (modal: "none" | "menuFavorite" | "menuSpace") => void;
  onNavigateMobile?: () => void;
}

const SidebarContent = ({
  width,
  openModal,
  onNavigateMobile,
}: SidebarContentProps) => {
  const [spaceFilter, setSpaceFilter] = useState("");
  const [favOpen, setFavOpen] = useState(false);
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [creatingSection, setCreatingSection] = useState(false);
  const [sectionDraft, setSectionDraft] = useState("");
  const [archiveOpen, setArchiveOpen] = useState(false);

  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";

  const { data: favorites = [] } = useFavoritesQuery(workspaceId);
  const { data: recents = [] } = useRecentsQuery(workspaceId);
  const { data: sections = [] } = useSidebarSectionsQuery(workspaceId);
  const { data: hierarchy } = useWorkspaceHierarchy(workspaceId);
  const invalidateHierarchy = useInvalidateHierarchy();

  const handleNavigation = useCallback(
    (targetPath: string) => {
      if (!workspaceId) return;
      const nextUrl = `/${workspaceId}/${targetPath}`;
      if (pathname !== nextUrl) {
        router.push(nextUrl);
      }
      if (typeof window !== "undefined" && window.innerWidth < 768) {
        onNavigateMobile?.();
      }
    },
    [workspaceId, pathname, router, onNavigateMobile]
  );

  const navigateEntity = (entityType: string, entityId: string) => {
    if (!workspaceId) return;
    if (entityType === "list") {
      router.push(`/${workspaceId}/l/${entityId}`);
    } else if (entityType === "task") {
      router.push(`/t/${entityId}`);
    } else if (entityType === "space") {
      router.push(`/${workspaceId}/o/${entityId}`);
    }
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      onNavigateMobile?.();
    }
  };

  const resolveItemLabel = (entityType: string, entityId: string) => {
    if (entityType === "list") {
      return hierarchy?.lists.find((l) => l.id === entityId)?.name || "List";
    }
    if (entityType === "folder") {
      return hierarchy?.folders.find((f) => f.id === entityId)?.name || "Folder";
    }
    return hierarchy?.spaces.find((s) => s.id === entityId)?.name || "Space";
  };

  const handleCreateSection = async () => {
    const trimmed = sectionDraft.trim();
    setCreatingSection(false);
    setSectionDraft("");
    if (!trimmed || !workspaceId) return;
    await createSidebarSection(workspaceId, trimmed);
    await invalidateHierarchy(workspaceId);
  };

  return (
    <>
      <div className="flex flex-col flex-1 min-h-0">
        <nav aria-label="Workspace hubs" className="px-2 py-2 space-y-0.5">
          {buttons.map((button) => {
            const isActive = pathname === `/${workspaceId}/${button.path}`;
            return (
              <Button
                key={button.path}
                label={button.label}
                icon={button.icon}
                active={isActive}
                implemented={button.implemented}
                onClick={() => handleNavigation(button.path)}
                width={width}
              />
            );
          })}
        </nav>

        <div className="mx-3 h-px bg-cu-border" />

        {/* Favorites & Recents */}
        <div className="px-2 py-1.5 space-y-1">
          <button
            type="button"
            onClick={() => setFavOpen((v) => !v)}
            className="flex w-full items-center justify-between px-1.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-cu-text-muted hover:text-cu-text"
          >
            <span className="flex items-center gap-1">
              <FaStar className="text-[10px] text-amber-500" />
              Favorites
            </span>
            <span className="text-[10px]">{favorites.length}</span>
          </button>
          {favOpen && (
            <div className="space-y-0.5 pl-2">
              {favorites.length === 0 ? (
                <p className="px-2 py-1 text-[11px] text-cu-text-muted">
                  Star any space, folder, list, or task.
                </p>
              ) : (
                favorites.map((fav) => (
                  <button
                    key={fav.id}
                    type="button"
                    onClick={() => navigateEntity(fav.entityType, fav.entityId)}
                    className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs text-cu-text-secondary hover:bg-cu-hover hover:text-cu-text"
                  >
                    <FaStar className="text-[10px] shrink-0 text-amber-500" />
                    <span className="truncate">{fav.label || fav.entityType}</span>
                  </button>
                ))
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setRecentsOpen((v) => !v)}
            className="flex w-full items-center justify-between px-1.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-cu-text-muted hover:text-cu-text"
          >
            <span>Recents</span>
            <span className="text-[10px]">{recents.length}</span>
          </button>
          {recentsOpen && (
            <div className="space-y-0.5 pl-2">
              {recents.length === 0 ? (
                <p className="px-2 py-1 text-[11px] text-cu-text-muted">
                  Recently opened lists and tasks appear here.
                </p>
              ) : (
                recents.slice(0, 6).map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => navigateEntity(rec.entityType, rec.entityId)}
                    className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs text-cu-text-secondary hover:bg-cu-hover hover:text-cu-text"
                  >
                    <Icons.ListOutline className="text-[12px] shrink-0" />
                    <span className="truncate">{rec.label || rec.entityType}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Custom Sidebar Sections */}
        {(sections.length > 0 || creatingSection) && (
          <div className="px-2 py-1 space-y-1 border-t border-cu-border">
            {sections.map((section) => (
              <div key={section.id} className="space-y-0.5">
                <div className="group flex items-center justify-between px-1.5 py-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await updateSidebarSection(section.id, {
                        isCollapsed: !section.isCollapsed,
                      });
                      await invalidateHierarchy(workspaceId);
                    }}
                    className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-cu-text-muted hover:text-cu-text truncate"
                  >
                    {section.isCollapsed ? (
                      <Icons.IoMdArrowDropright className="text-[13px]" />
                    ) : (
                      <Icons.IoMdArrowDropdown className="text-[13px]" />
                    )}
                    <span className="truncate">{section.name}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete section ${section.name}`}
                    onClick={async () => {
                      await deleteSidebarSection(section.id);
                      await invalidateHierarchy(workspaceId);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-cu-text-muted hover:text-red-500 p-0.5"
                  >
                    <Icons.CloseIcon className="text-[11px]" />
                  </button>
                </div>
                {!section.isCollapsed &&
                  section.items.map((item) => (
                    <div
                      key={item.id}
                      className="group flex items-center justify-between pl-4 pr-1 py-0.5 rounded-md hover:bg-cu-hover"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          navigateEntity(item.entityType, item.entityId)
                        }
                        className="truncate text-xs text-cu-text-secondary hover:text-cu-text flex-1 text-left"
                      >
                        {resolveItemLabel(item.entityType, item.entityId)}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await removeFromSidebarSection(item.id);
                          await invalidateHierarchy(workspaceId);
                        }}
                        className="opacity-0 group-hover:opacity-100 text-[10px] text-cu-text-muted hover:text-cu-text"
                      >
                        ×
                      </button>
                    </div>
                  ))}
              </div>
            ))}
            {creatingSection && (
              <input
                autoFocus
                value={sectionDraft}
                onChange={(e) => setSectionDraft(e.target.value)}
                onBlur={() => void handleCreateSection()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleCreateSection();
                  if (e.key === "Escape") {
                    setCreatingSection(false);
                    setSectionDraft("");
                  }
                }}
                placeholder="Section name..."
                className="w-full rounded border border-cu-accent bg-cu-page px-2 py-1 text-xs text-cu-text focus:outline-none"
              />
            )}
          </div>
        )}

        <div className="mx-3 h-px bg-cu-border" />

        <div className="flex flex-col flex-1 min-h-0 py-2">
          <div className="flex items-center justify-between px-3 py-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-cu-text-muted">
              Spaces
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCreatingSection(true)}
                aria-label="New sidebar section"
                title="New sidebar section"
                className="flex justify-center items-center w-6 h-6 rounded-md hover:bg-cu-hover text-cu-text-muted hover:text-cu-text transition-colors text-xs"
              >
                §
              </button>
              <button
                type="button"
                onClick={openModal}
                aria-label="Create Space"
                title="Create Space"
                className="flex justify-center items-center w-6 h-6 rounded-md bg-cu-accent hover:bg-cu-accent-hover text-white transition-colors"
              >
                <Icons.PlusIcon className="text-[13px]" />
              </button>
            </div>
          </div>

          <div className="px-2.5 py-1.5">
            <div className="flex items-center gap-1.5 rounded-md border border-cu-border bg-cu-page px-2 py-1">
              <Icons.SearchIcon className="text-[13px] text-cu-text-muted shrink-0" />
              <input
                type="text"
                value={spaceFilter}
                onChange={(e) => setSpaceFilter(e.target.value)}
                placeholder="Filter spaces..."
                className="w-full min-w-0 bg-transparent text-xs text-cu-text placeholder:text-cu-text-muted focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar px-2 py-1">
            <SpaceButtons
              width={width}
              filterQuery={spaceFilter}
              onCreateSpace={openModal}
              onNavigateMobile={onNavigateMobile}
            />
          </div>
        </div>

        <div className="border-t border-cu-border p-2 shrink-0">
          <button
            type="button"
            onClick={() => setArchiveOpen(true)}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium text-cu-text-secondary hover:bg-cu-hover hover:text-cu-text transition-colors"
          >
            <Icons.Trash className="text-[14px]" />
            <span>Archive & Trash</span>
          </button>
        </div>
      </div>

      <ArchiveTrashModal
        open={archiveOpen}
        workspaceId={workspaceId}
        onClose={() => setArchiveOpen(false)}
      />
    </>
  );
};

export default SidebarContent;
