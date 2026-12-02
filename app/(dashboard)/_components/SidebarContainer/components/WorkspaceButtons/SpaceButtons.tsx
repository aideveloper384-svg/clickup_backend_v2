"use client";
import React, { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Icons } from "@/icons/icons";
import { FaFolder, FaFolderOpen, FaRegStar, FaStar } from "react-icons/fa";
import { useData } from "@/context/DataProvider/DataProvider";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import {
  useFavoritesQuery,
  useInvalidateHierarchy,
  useSidebarSectionsQuery,
  useWorkspaceHierarchy,
} from "@/hooks/useWorkspaceHierarchy";
import {
  archiveFolder,
  archiveList,
  archiveSpace,
  assignToSidebarSection,
  createFolder,
  createListInHierarchy,
  duplicateFolder,
  duplicateList,
  duplicateSpace,
  recordRecent,
  reorderFolders,
  reorderLists,
  reorderSpaces,
  softDeleteFolder,
  softDeleteList,
  softDeleteSpace,
  toggleFavorite,
  updateFolder,
  updateListMetadata,
} from "@/lib/supabase/hierarchy";
import { updateExistingSpace } from "@/lib/supabase/data";
import type { Folder, List, Space } from "@/app/server-actions/types";
import { SidebarTreeSkeleton } from "@/app/(dashboard)/_components/ShellStates/ShellSkeleton";
import { EmptyState } from "@/app/(dashboard)/_components/ShellStates/EmptyState";
import { ListMetadataModal } from "../ListMetadataModal";
import { useQuery } from "@tanstack/react-query";
import getUsersAssignedToWorkspace from "@/app/server-actions/user/getUsersAssignedToWorkspace";

const FOLDER_COLORS: Array<{ key: string; hex: string }> = [
  { key: "indigo-500", hex: "#6366f1" },
  { key: "blue-500", hex: "#3b82f6" },
  { key: "emerald-600", hex: "#059669" },
  { key: "amber-500", hex: "#f59e0b" },
  { key: "rose-500", hex: "#f43f5e" },
  { key: "purple-500", hex: "#a855f7" },
  { key: "teal-500", hex: "#14b8a6" },
  { key: "slate-500", hex: "#64748b" },
];

const colorHex = (key?: string) =>
  FOLDER_COLORS.find((c) => c.key === key)?.hex ?? "#6366f1";

interface SpaceButtonsProps {
  width: number;
  filterQuery?: string;
  onCreateSpace?: () => void;
  onNavigateMobile?: () => void;
}

type InlineCreateTarget =
  | { kind: "folder"; spaceId: string; parentFolderId: string | null }
  | { kind: "list"; spaceId: string; folderId: string | null }
  | null;

type DragPayload =
  | { kind: "space"; id: string }
  | { kind: "folder"; id: string; spaceId: string }
  | { kind: "list"; id: string; spaceId: string };

const SpaceButtons = ({
  filterQuery = "",
  onCreateSpace,
  onNavigateMobile,
}: SpaceButtonsProps) => {
  const router = useRouter();
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";

  const {
    spaceId: ctxSpaceId,
    listId: ctxListId,
    setSpaceName,
    setSpaceId,
    setListId,
    setListName,
  } = useData();

  const { data: hierarchy, isLoading } = useWorkspaceHierarchy(workspaceId);
  const { data: favorites = [] } = useFavoritesQuery(workspaceId);
  const { data: sections = [] } = useSidebarSectionsQuery(workspaceId);
  const { data: workspaceMembers = [] } = useQuery({
    queryKey: ["users", workspaceId],
    queryFn: () => getUsersAssignedToWorkspace(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const invalidateHierarchy = useInvalidateHierarchy();

  const spaces = hierarchy?.spaces ?? [];
  const folders = hierarchy?.folders ?? [];
  const lists = hierarchy?.lists ?? [];

  const [expandedSpaces, setExpandedSpaces] = useState<Record<string, boolean>>({});
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{
    kind: "space" | "folder" | "list";
    id: string;
    spaceId?: string;
    isPrivate?: boolean;
    value: string;
  } | null>(null);
  const [inlineCreate, setInlineCreate] = useState<InlineCreateTarget>(null);
  const [inlineDraft, setInlineDraft] = useState("");
  const [editingList, setEditingList] = useState<List | null>(null);
  const [dragItem, setDragItem] = useState<DragPayload | null>(null);

  useEffect(() => {
    if (ctxSpaceId) {
      setExpandedSpaces((prev) =>
        prev[ctxSpaceId] ? prev : { ...prev, [ctxSpaceId]: true }
      );
    }
  }, [ctxSpaceId]);

  useEffect(() => {
    if (!ctxListId) return;
    const activeList = lists.find((l) => l.id === ctxListId);
    if (activeList?.spaceId) {
      setExpandedSpaces((prev) => ({ ...prev, [activeList.spaceId!]: true }));
    }
    if (activeList?.folderId) {
      setExpandedFolders((prev) => ({ ...prev, [activeList.folderId!]: true }));
    }
  }, [ctxListId, lists]);

  const favKeys = useMemo(
    () => new Set(favorites.map((f) => `${f.entityType}:${f.entityId}`)),
    [favorites]
  );

  const normalizedFilter = filterQuery.trim().toLowerCase();
  const visibleSpaces = normalizedFilter
    ? spaces.filter(
        (s) =>
          s.name.toLowerCase().includes(normalizedFilter) ||
          folders.some(
            (f) =>
              f.spaceId === s.id &&
              f.name.toLowerCase().includes(normalizedFilter)
          ) ||
          lists.some(
            (l) =>
              l.spaceId === s.id &&
              l.name.toLowerCase().includes(normalizedFilter)
          )
      )
    : spaces;

  const commitInlineCreate = async () => {
    if (!inlineCreate || !inlineDraft.trim()) {
      setInlineCreate(null);
      setInlineDraft("");
      return;
    }
    const name = inlineDraft.trim();
    const target = inlineCreate;
    setInlineCreate(null);
    setInlineDraft("");
    if (target.kind === "folder") {
      await createFolder({
        spaceId: target.spaceId,
        parentFolderId: target.parentFolderId,
        name,
      });
      setExpandedSpaces((prev) => ({ ...prev, [target.spaceId]: true }));
      if (target.parentFolderId) {
        setExpandedFolders((prev) => ({
          ...prev,
          [target.parentFolderId!]: true,
        }));
      }
    } else {
      const created = await createListInHierarchy({
        spaceId: target.spaceId,
        folderId: target.folderId,
        name,
      });
      setExpandedSpaces((prev) => ({ ...prev, [target.spaceId]: true }));
      if (target.folderId) {
        setExpandedFolders((prev) => ({ ...prev, [target.folderId!]: true }));
      }
      handleListClick(created, target.spaceId);
    }
    await invalidateHierarchy(workspaceId);
  };

  const commitRename = async () => {
    if (!renaming) return;
    const trimmed = renaming.value.trim();
    const target = renaming;
    setRenaming(null);
    if (!trimmed) return;
    if (target.kind === "space") {
      await updateExistingSpace(
        workspaceId,
        trimmed,
        target.id,
        Boolean(target.isPrivate)
      );
    } else if (target.kind === "folder") {
      await updateFolder(target.id, { name: trimmed });
    } else {
      await updateListMetadata(target.id, { name: trimmed });
    }
    await invalidateHierarchy(workspaceId);
  };

  const handleListClick = (list: List, parentSpaceId: string) => {
    if (!workspaceId) return;
    const space = spaces.find((s) => s.id === parentSpaceId);
    setSpaceId(parentSpaceId);
    if (space) setSpaceName(space.name);
    setListId(list.id);
    setListName(list.name);
    localStorage.setItem("spaceId", parentSpaceId);
    localStorage.setItem("listId", list.id);
    void recordRecent({
      workspaceId,
      entityType: "list",
      entityId: list.id,
      label: list.name,
    }).then(() => invalidateHierarchy(workspaceId));
    router.push(`/${workspaceId}/l/${list.id}`);
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      onNavigateMobile?.();
    }
  };

  const handleDropOnSpace = async (targetSpace: Space) => {
    if (!dragItem) return;
    setDragItem(null);
    if (dragItem.kind === "space" && dragItem.id !== targetSpace.id) {
      const idx = spaces.findIndex((s) => s.id === targetSpace.id);
      await reorderSpaces([
        { id: dragItem.id, position: idx },
        { id: targetSpace.id, position: idx + 1 },
      ]);
      await invalidateHierarchy(workspaceId);
    } else if (dragItem.kind === "folder" && dragItem.spaceId === targetSpace.id) {
      await updateFolder(dragItem.id, { parentFolderId: null });
      await invalidateHierarchy(workspaceId);
    } else if (dragItem.kind === "list" && dragItem.spaceId === targetSpace.id) {
      await updateListMetadata(dragItem.id, { folderId: null });
      await invalidateHierarchy(workspaceId);
    }
  };

  const handleDropOnFolder = async (targetFolder: Folder) => {
    if (!dragItem) return;
    setDragItem(null);
    if (dragItem.kind === "list" && dragItem.spaceId === targetFolder.spaceId) {
      await updateListMetadata(dragItem.id, { folderId: targetFolder.id });
      setExpandedFolders((prev) => ({ ...prev, [targetFolder.id]: true }));
      await invalidateHierarchy(workspaceId);
    } else if (
      dragItem.kind === "folder" &&
      dragItem.id !== targetFolder.id &&
      dragItem.spaceId === targetFolder.spaceId
    ) {
      await reorderFolders([
        { id: dragItem.id, position: targetFolder.position + 1 },
      ]);
      await invalidateHierarchy(workspaceId);
    }
  };

  const handleDropOnList = async (targetList: List) => {
    if (!dragItem || dragItem.kind !== "list" || dragItem.id === targetList.id) {
      return;
    }
    setDragItem(null);
    if (dragItem.spaceId === targetList.spaceId) {
      await reorderLists([
        {
          id: dragItem.id,
          position: (targetList.position ?? 0) + 1,
          folderId: targetList.folderId ?? null,
        },
      ]);
      await invalidateHierarchy(workspaceId);
    }
  };

  const renderFolderBranch = (
    space: Space,
    parentFolderId: string | null,
    depth: number
  ): React.ReactNode => {
    const childFolders = folders.filter(
      (f) => f.spaceId === space.id && (f.parentFolderId ?? null) === parentFolderId
    );
    const childLists = lists.filter(
      (l) => l.spaceId === space.id && (l.folderId ?? null) === parentFolderId
    );

    return (
      <>
        {childFolders.map((folder) => {
          const isExpanded = Boolean(expandedFolders[folder.id]);
          const isFav = favKeys.has(`folder:${folder.id}`);
          const menuKey = `folder:${folder.id}`;
          return (
            <div key={folder.id} className="select-none">
              <div
                draggable
                onDragStart={() =>
                  setDragItem({ kind: "folder", id: folder.id, spaceId: space.id })
                }
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.stopPropagation();
                  void handleDropOnFolder(folder);
                }}
                style={{ paddingLeft: `${depth * 12 + 4}px` }}
                className="group/item relative flex items-center justify-between gap-1 rounded-md py-1 pr-1 hover:bg-cu-hover text-cu-text transition-colors"
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <button
                    type="button"
                    aria-label={isExpanded ? "Collapse folder" : "Expand folder"}
                    onClick={() =>
                      setExpandedFolders((prev) => ({
                        ...prev,
                        [folder.id]: !isExpanded,
                      }))
                    }
                    className="flex h-5 w-4 shrink-0 items-center justify-center text-cu-text-muted hover:text-cu-text"
                  >
                    {isExpanded ? (
                      <Icons.IoMdArrowDropdown className="text-[14px]" />
                    ) : (
                      <Icons.IoMdArrowDropright className="text-[14px]" />
                    )}
                  </button>
                  <span
                    className="shrink-0 text-[13px]"
                    style={{ color: colorHex(folder.color) }}
                  >
                    {isExpanded ? <FaFolderOpen /> : <FaFolder />}
                  </span>

                  {renaming?.kind === "folder" && renaming.id === folder.id ? (
                    <input
                      autoFocus
                      value={renaming.value}
                      onChange={(e) =>
                        setRenaming({ ...renaming, value: e.target.value })
                      }
                      onBlur={() => void commitRename()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void commitRename();
                        if (e.key === "Escape") setRenaming(null);
                      }}
                      className="min-w-0 flex-1 rounded border border-cu-accent bg-cu-page px-1.5 py-0.5 text-xs text-cu-text focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedFolders((prev) => ({
                          ...prev,
                          [folder.id]: !isExpanded,
                        }))
                      }
                      onDoubleClick={() =>
                        setRenaming({
                          kind: "folder",
                          id: folder.id,
                          value: folder.name,
                        })
                      }
                      className="truncate text-left text-[12.5px] font-medium text-cu-text flex-1"
                    >
                      {folder.name}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-0.5 opacity-0 group-hover/item:opacity-100 transition-opacity shrink-0">
                  <button
                    type="button"
                    title="New List in folder"
                    aria-label={`New list in ${folder.name}`}
                    onClick={() => {
                      setExpandedFolders((prev) => ({ ...prev, [folder.id]: true }));
                      setInlineCreate({
                        kind: "list",
                        spaceId: space.id,
                        folderId: folder.id,
                      });
                      setInlineDraft("");
                    }}
                    className="flex h-5 w-5 items-center justify-center rounded hover:bg-cu-page text-cu-text-secondary"
                  >
                    <Icons.PlusIcon className="text-[12px]" />
                  </button>
                  <button
                    type="button"
                    title="Folder actions"
                    aria-label={`Actions for ${folder.name}`}
                    onClick={() =>
                      setOpenMenuId(openMenuId === menuKey ? null : menuKey)
                    }
                    className="flex h-5 w-5 items-center justify-center rounded hover:bg-cu-page text-cu-text-secondary"
                  >
                    <Icons.ThreeDotsIcon className="text-[12px]" />
                  </button>
                </div>

                {openMenuId === menuKey && (
                  <div
                    onMouseLeave={() => setOpenMenuId(null)}
                    className="absolute right-1 top-full mt-1 w-48 rounded-lg border border-cu-border bg-cu-elevated p-1.5 shadow-xl z-50 text-xs space-y-0.5"
                  >
                    <MenuAction
                      label="New List"
                      onClick={() => {
                        setOpenMenuId(null);
                        setExpandedFolders((prev) => ({ ...prev, [folder.id]: true }));
                        setInlineCreate({
                          kind: "list",
                          spaceId: space.id,
                          folderId: folder.id,
                        });
                      }}
                    />
                    <MenuAction
                      label="New Subfolder"
                      onClick={() => {
                        setOpenMenuId(null);
                        setExpandedFolders((prev) => ({ ...prev, [folder.id]: true }));
                        setInlineCreate({
                          kind: "folder",
                          spaceId: space.id,
                          parentFolderId: folder.id,
                        });
                      }}
                    />
                    <MenuAction
                      label="Rename"
                      onClick={() => {
                        setOpenMenuId(null);
                        setRenaming({
                          kind: "folder",
                          id: folder.id,
                          value: folder.name,
                        });
                      }}
                    />
                    <MenuAction
                      label="Duplicate"
                      onClick={async () => {
                        setOpenMenuId(null);
                        await duplicateFolder(folder.id);
                        await invalidateHierarchy(workspaceId);
                      }}
                    />
                    <MenuAction
                      label={isFav ? "Remove Favorite" : "Add to Favorites"}
                      onClick={async () => {
                        setOpenMenuId(null);
                        await toggleFavorite({
                          workspaceId,
                          entityType: "folder",
                          entityId: folder.id,
                          label: folder.name,
                        });
                        await invalidateHierarchy(workspaceId);
                      }}
                    />
                    <div className="px-2 py-1 border-t border-cu-border mt-1">
                      <p className="text-[10px] text-cu-text-muted mb-1">Color</p>
                      <div className="flex flex-wrap gap-1">
                        {FOLDER_COLORS.map((c) => (
                          <button
                            key={c.key}
                            type="button"
                            onClick={async () => {
                              setOpenMenuId(null);
                              await updateFolder(folder.id, { color: c.key });
                              await invalidateHierarchy(workspaceId);
                            }}
                            className="h-4 w-4 rounded-full border border-white/20"
                            style={{ backgroundColor: c.hex }}
                            aria-label={`Color ${c.key}`}
                          />
                        ))}
                      </div>
                    </div>
                    {sections.length > 0 && (
                      <div className="border-t border-cu-border pt-1">
                        {sections.map((sec) => (
                          <MenuAction
                            key={sec.id}
                            label={`Pin to ${sec.name}`}
                            onClick={async () => {
                              setOpenMenuId(null);
                              await assignToSidebarSection(sec.id, "folder", folder.id);
                              await invalidateHierarchy(workspaceId);
                            }}
                          />
                        ))}
                      </div>
                    )}
                    <div className="border-t border-cu-border pt-1">
                      <MenuAction
                        label="Archive"
                        onClick={async () => {
                          setOpenMenuId(null);
                          await archiveFolder(folder.id);
                          await invalidateHierarchy(workspaceId);
                        }}
                      />
                      <MenuAction
                        label="Move to Trash"
                        danger
                        onClick={async () => {
                          setOpenMenuId(null);
                          await softDeleteFolder(folder.id);
                          await invalidateHierarchy(workspaceId);
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {isExpanded && (
                <div className="space-y-0.5">
                  {inlineCreate?.kind === "folder" &&
                    inlineCreate.parentFolderId === folder.id && (
                      <InlineCreateRow
                        depth={depth + 1}
                        placeholder="Subfolder name..."
                        value={inlineDraft}
                        onChange={setInlineDraft}
                        onCommit={() => void commitInlineCreate()}
                        onCancel={() => {
                          setInlineCreate(null);
                          setInlineDraft("");
                        }}
                      />
                    )}
                  {inlineCreate?.kind === "list" &&
                    inlineCreate.folderId === folder.id && (
                      <InlineCreateRow
                        depth={depth + 1}
                        placeholder="List name..."
                        value={inlineDraft}
                        onChange={setInlineDraft}
                        onCommit={() => void commitInlineCreate()}
                        onCancel={() => {
                          setInlineCreate(null);
                          setInlineDraft("");
                        }}
                      />
                    )}
                  {renderFolderBranch(space, folder.id, depth + 1)}
                </div>
              )}
            </div>
          );
        })}

        {childLists.map((list) => {
          const isActive = ctxListId === list.id;
          const isFav = favKeys.has(`list:${list.id}`);
          const menuKey = `list:${list.id}`;
          return (
            <div
              key={list.id}
              draggable
              onDragStart={() =>
                setDragItem({ kind: "list", id: list.id, spaceId: space.id })
              }
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.stopPropagation();
                void handleDropOnList(list);
              }}
              style={{ paddingLeft: `${depth * 12 + 12}px` }}
              className={`group/item relative flex items-center justify-between gap-1 rounded-md py-1 pr-1 transition-colors ${
                isActive
                  ? "bg-cu-accent-soft text-cu-accent-text font-medium"
                  : "text-cu-text-secondary hover:bg-cu-hover hover:text-cu-text"
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <Icons.ListOutline className="text-[14px] shrink-0" />
                {renaming?.kind === "list" && renaming.id === list.id ? (
                  <input
                    autoFocus
                    value={renaming.value}
                    onChange={(e) =>
                      setRenaming({ ...renaming, value: e.target.value })
                    }
                    onBlur={() => void commitRename()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void commitRename();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                    className="min-w-0 flex-1 rounded border border-cu-accent bg-cu-page px-1.5 py-0.5 text-xs text-cu-text focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => handleListClick(list, space.id)}
                    onDoubleClick={() =>
                      setRenaming({ kind: "list", id: list.id, value: list.name })
                    }
                    className="truncate text-left text-[12.5px] flex-1"
                  >
                    {list.name}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-0.5 opacity-0 group-hover/item:opacity-100 transition-opacity shrink-0">
                <button
                  type="button"
                  aria-label={`Favorite ${list.name}`}
                  onClick={async (e) => {
                    e.stopPropagation();
                    await toggleFavorite({
                      workspaceId,
                      entityType: "list",
                      entityId: list.id,
                      label: list.name,
                    });
                    await invalidateHierarchy(workspaceId);
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded hover:bg-cu-page"
                >
                  {isFav ? (
                    <FaStar className="text-[10px] text-amber-500" />
                  ) : (
                    <FaRegStar className="text-[10px] text-cu-text-muted" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Actions for ${list.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenMenuId(openMenuId === menuKey ? null : menuKey);
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded hover:bg-cu-page"
                >
                  <Icons.ThreeDotsIcon className="text-[12px]" />
                </button>
              </div>

              {openMenuId === menuKey && (
                <div
                  onMouseLeave={() => setOpenMenuId(null)}
                  className="absolute right-1 top-full mt-1 w-44 rounded-lg border border-cu-border bg-cu-elevated p-1.5 shadow-xl z-50 text-xs space-y-0.5"
                >
                  <MenuAction
                    label="List Info & Settings"
                    onClick={() => {
                      setOpenMenuId(null);
                      setEditingList(list);
                    }}
                  />
                  <MenuAction
                    label="Rename"
                    onClick={() => {
                      setOpenMenuId(null);
                      setRenaming({ kind: "list", id: list.id, value: list.name });
                    }}
                  />
                  <MenuAction
                    label="Duplicate"
                    onClick={async () => {
                      setOpenMenuId(null);
                      await duplicateList(list.id);
                      await invalidateHierarchy(workspaceId);
                    }}
                  />
                  {sections.length > 0 && (
                    <div className="border-t border-cu-border pt-1">
                      {sections.map((sec) => (
                        <MenuAction
                          key={sec.id}
                          label={`Pin to ${sec.name}`}
                          onClick={async () => {
                            setOpenMenuId(null);
                            await assignToSidebarSection(sec.id, "list", list.id);
                            await invalidateHierarchy(workspaceId);
                          }}
                        />
                      ))}
                    </div>
                  )}
                  <div className="border-t border-cu-border pt-1">
                    <MenuAction
                      label="Archive"
                      onClick={async () => {
                        setOpenMenuId(null);
                        await archiveList(list.id);
                        await invalidateHierarchy(workspaceId);
                      }}
                    />
                    <MenuAction
                      label="Move to Trash"
                      danger
                      onClick={async () => {
                        setOpenMenuId(null);
                        await softDeleteList(list.id);
                        await invalidateHierarchy(workspaceId);
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </>
    );
  };

  if (isLoading) {
    return <SidebarTreeSkeleton />;
  }

  return (
    <>
      <div className="flex w-full flex-col gap-0.5">
        {visibleSpaces.length > 0 ? (
          visibleSpaces.map((space) => {
            const isExpanded = Boolean(expandedSpaces[space.id]);
            const isFav = favKeys.has(`space:${space.id}`);
            const menuKey = `space:${space.id}`;
            const spaceColor =
              space.icon?.activeColor || "indigo-500";
            return (
              <div key={space.id} className="space-y-0.5">
                <div
                  draggable
                  onDragStart={() =>
                    setDragItem({ kind: "space", id: space.id })
                  }
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => void handleDropOnSpace(space)}
                  className="group/item relative flex items-center justify-between gap-1 rounded-md px-1 py-1 hover:bg-cu-hover text-cu-text transition-colors"
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <button
                      type="button"
                      aria-label={isExpanded ? "Collapse space" : "Expand space"}
                      onClick={() =>
                        setExpandedSpaces((prev) => ({
                          ...prev,
                          [space.id]: !isExpanded,
                        }))
                      }
                      className="flex h-5 w-4 shrink-0 items-center justify-center text-cu-text-muted hover:text-cu-text"
                    >
                      {isExpanded ? (
                        <Icons.IoMdArrowDropdown className="text-[14px]" />
                      ) : (
                        <Icons.IoMdArrowDropright className="text-[14px]" />
                      )}
                    </button>

                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-bold text-white"
                      style={{ backgroundColor: colorHex(spaceColor) }}
                    >
                      {space.name.trim().charAt(0).toUpperCase() || "S"}
                    </span>

                    {renaming?.kind === "space" && renaming.id === space.id ? (
                      <input
                        autoFocus
                        value={renaming.value}
                        onChange={(e) =>
                          setRenaming({ ...renaming, value: e.target.value })
                        }
                        onBlur={() => void commitRename()}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void commitRename();
                          if (e.key === "Escape") setRenaming(null);
                        }}
                        className="min-w-0 flex-1 rounded border border-cu-accent bg-cu-page px-1.5 py-0.5 text-xs text-cu-text focus:outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSpaces((prev) => ({
                            ...prev,
                            [space.id]: !isExpanded,
                          }))
                        }
                        onDoubleClick={() =>
                          setRenaming({
                            kind: "space",
                            id: space.id,
                            isPrivate: space.isPrivate,
                            value: space.name,
                          })
                        }
                        className="truncate text-left text-[13px] font-medium flex-1"
                      >
                        {space.name}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 opacity-0 group-hover/item:opacity-100 transition-opacity shrink-0">
                    <button
                      type="button"
                      title="Create List or Folder"
                      aria-label={`Add inside ${space.name}`}
                      onClick={() => {
                        setExpandedSpaces((prev) => ({ ...prev, [space.id]: true }));
                        setOpenMenuId(openMenuId === menuKey ? null : menuKey);
                      }}
                      className="flex h-5 w-5 items-center justify-center rounded hover:bg-cu-page text-cu-text-secondary"
                    >
                      <Icons.PlusIcon className="text-[12px]" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Actions for ${space.name}`}
                      onClick={() =>
                        setOpenMenuId(openMenuId === menuKey ? null : menuKey)
                      }
                      className="flex h-5 w-5 items-center justify-center rounded hover:bg-cu-page text-cu-text-secondary"
                    >
                      <Icons.ThreeDotsIcon className="text-[12px]" />
                    </button>
                  </div>

                  {openMenuId === menuKey && (
                    <div
                      onMouseLeave={() => setOpenMenuId(null)}
                      className="absolute right-1 top-full mt-1 w-44 rounded-lg border border-cu-border bg-cu-elevated p-1.5 shadow-xl z-50 text-xs space-y-0.5"
                    >
                      <MenuAction
                        label="New List"
                        onClick={() => {
                          setOpenMenuId(null);
                          setExpandedSpaces((prev) => ({ ...prev, [space.id]: true }));
                          setInlineCreate({
                            kind: "list",
                            spaceId: space.id,
                            folderId: null,
                          });
                        }}
                      />
                      <MenuAction
                        label="New Folder"
                        onClick={() => {
                          setOpenMenuId(null);
                          setExpandedSpaces((prev) => ({ ...prev, [space.id]: true }));
                          setInlineCreate({
                            kind: "folder",
                            spaceId: space.id,
                            parentFolderId: null,
                          });
                        }}
                      />
                      <MenuAction
                        label="Rename"
                        onClick={() => {
                          setOpenMenuId(null);
                          setRenaming({
                            kind: "space",
                            id: space.id,
                            isPrivate: space.isPrivate,
                            value: space.name,
                          });
                        }}
                      />
                      <MenuAction
                        label="Duplicate"
                        onClick={async () => {
                          setOpenMenuId(null);
                          await duplicateSpace(space.id);
                          await invalidateHierarchy(workspaceId);
                        }}
                      />
                      <MenuAction
                        label={isFav ? "Remove Favorite" : "Add to Favorites"}
                        onClick={async () => {
                          setOpenMenuId(null);
                          await toggleFavorite({
                            workspaceId,
                            entityType: "space",
                            entityId: space.id,
                            label: space.name,
                          });
                          await invalidateHierarchy(workspaceId);
                        }}
                      />
                      <div className="border-t border-cu-border pt-1">
                        <MenuAction
                          label="Archive"
                          onClick={async () => {
                            setOpenMenuId(null);
                            await archiveSpace(space.id);
                            await invalidateHierarchy(workspaceId);
                          }}
                        />
                        <MenuAction
                          label="Move to Trash"
                          danger
                          onClick={async () => {
                            setOpenMenuId(null);
                            await softDeleteSpace(space.id);
                            await invalidateHierarchy(workspaceId);
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {isExpanded && (
                  <div className="space-y-0.5">
                    {inlineCreate?.kind === "folder" &&
                      inlineCreate.spaceId === space.id &&
                      inlineCreate.parentFolderId === null && (
                        <InlineCreateRow
                          depth={1}
                          placeholder="Folder name..."
                          value={inlineDraft}
                          onChange={setInlineDraft}
                          onCommit={() => void commitInlineCreate()}
                          onCancel={() => {
                            setInlineCreate(null);
                            setInlineDraft("");
                          }}
                        />
                      )}
                    {inlineCreate?.kind === "list" &&
                      inlineCreate.spaceId === space.id &&
                      inlineCreate.folderId === null && (
                        <InlineCreateRow
                          depth={1}
                          placeholder="List name..."
                          value={inlineDraft}
                          onChange={setInlineDraft}
                          onCommit={() => void commitInlineCreate()}
                          onCancel={() => {
                            setInlineCreate(null);
                            setInlineDraft("");
                          }}
                        />
                      )}
                    {renderFolderBranch(space, null, 1)}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <EmptyState
            title="No spaces found"
            description={
              normalizedFilter
                ? "Try a different filter keyword."
                : "Create your first Space to organize folders, lists, and tasks."
            }
            action={
              !normalizedFilter && onCreateSpace ? (
                <button
                  type="button"
                  onClick={onCreateSpace}
                  className="rounded-md bg-cu-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-cu-accent-hover"
                >
                  Create Space
                </button>
              ) : undefined
            }
            className="py-5 px-3"
          />
        )}
      </div>

      <ListMetadataModal
        list={editingList}
        workspaceId={workspaceId}
        members={workspaceMembers}
        onClose={() => setEditingList(null)}
      />
    </>
  );
};

function MenuAction({
  label,
  danger,
  onClick,
}: {
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`block w-full rounded-md px-2 py-1 text-left transition-colors ${
        danger
          ? "text-red-600 dark:text-red-400 hover:bg-red-500/10"
          : "text-cu-text hover:bg-cu-hover"
      }`}
    >
      {label}
    </button>
  );
}

function InlineCreateRow({
  depth,
  placeholder,
  value,
  onChange,
  onCommit,
  onCancel,
}: {
  depth: number;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  return (
    <div style={{ paddingLeft: `${depth * 12 + 8}px` }} className="pr-1 py-0.5">
      <input
        autoFocus
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onCommit}
        onKeyDown={(e) => {
          if (e.key === "Enter") onCommit();
          if (e.key === "Escape") onCancel();
        }}
        className="w-full rounded border border-cu-accent bg-cu-page px-2 py-1 text-xs text-cu-text focus:outline-none"
      />
    </div>
  );
}

export default SpaceButtons;
