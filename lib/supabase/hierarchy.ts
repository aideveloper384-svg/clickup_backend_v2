import { createClient } from "./client";
import { requireCurrentUserId } from "./auth";
import {
  mapFavorite,
  mapFolder,
  mapList,
  mapRecent,
  mapSidebarSection,
  mapSpace,
  mapTask,
} from "./mappers";
import type {
  FavoriteItem,
  Folder,
  HierarchyEntityType,
  List,
  RecentItem,
  SidebarSection,
  SidebarSectionItem,
  Space,
  Task,
} from "@/app/server-actions/types";

type AnyRow = Record<string, unknown>;

function rows<T = AnyRow>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function assertOk(error: { message?: string } | null, fallback: string) {
  if (error) throw new Error(error.message || fallback);
}

export interface WorkspaceHierarchy {
  spaces: Space[];
  folders: Folder[];
  lists: List[];
}

/** Loads active (non-archived, non-deleted) spaces, folders, and lists. */
export async function getWorkspaceHierarchy(
  workspaceId: string
): Promise<WorkspaceHierarchy> {
  if (!workspaceId) return { spaces: [], folders: [], lists: [] };
  const supabase = createClient();

  const [spacesRes, foldersRes, listsRes] = await Promise.all([
    supabase
      .from("spaces")
      .select("*")
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("folders")
      .select("*, spaces!inner(workspace_id)")
      .eq("spaces.workspace_id", workspaceId)
      .is("archived_at", null)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("lists")
      .select("*, spaces!inner(workspace_id)")
      .eq("spaces.workspace_id", workspaceId)
      .is("archived_at", null)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  assertOk(spacesRes.error, "Could not load spaces.");
  assertOk(foldersRes.error, "Could not load folders.");
  assertOk(listsRes.error, "Could not load lists.");

  return {
    spaces: rows(spacesRes.data).map(mapSpace),
    folders: rows(foldersRes.data).map(mapFolder),
    lists: rows(listsRes.data).map(mapList),
  };
}

/* -------------------------------------------------------------------------- */
/* Folders (with Subfolders & Colors)                                         */
/* -------------------------------------------------------------------------- */

export async function createFolder(input: {
  spaceId: string;
  parentFolderId?: string | null;
  name: string;
  color?: string;
  isPrivate?: boolean;
  position?: number;
}): Promise<Folder> {
  await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("folders")
    .insert({
      space_id: input.spaceId,
      parent_folder_id: input.parentFolderId ?? null,
      name: input.name.trim(),
      color: input.color ?? "indigo-500",
      is_private: Boolean(input.isPrivate),
      position: input.position ?? 0,
    })
    .select("*")
    .single();
  assertOk(error, "Could not create folder.");
  return mapFolder(data as AnyRow);
}

export async function updateFolder(
  folderId: string,
  patch: {
    name?: string;
    color?: string;
    isPrivate?: boolean;
    parentFolderId?: string | null;
    position?: number;
  }
): Promise<Folder> {
  await requireCurrentUserId();
  const dbPatch: AnyRow = {};
  if (patch.name !== undefined) dbPatch.name = patch.name.trim();
  if (patch.color !== undefined) dbPatch.color = patch.color;
  if (patch.isPrivate !== undefined) dbPatch.is_private = patch.isPrivate;
  if (patch.parentFolderId !== undefined)
    dbPatch.parent_folder_id = patch.parentFolderId;
  if (patch.position !== undefined) dbPatch.position = patch.position;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("folders")
    .update(dbPatch)
    .eq("id", folderId)
    .select("*")
    .single();
  assertOk(error, "Could not update folder.");
  return mapFolder(data as AnyRow);
}

export async function duplicateFolder(folderId: string): Promise<Folder> {
  await requireCurrentUserId();
  const supabase = createClient();
  const { data: source, error: readErr } = await supabase
    .from("folders")
    .select("*")
    .eq("id", folderId)
    .single();
  assertOk(readErr, "Folder not found.");

  const src = source as AnyRow;
  const created = await createFolder({
    spaceId: String(src.space_id),
    parentFolderId: src.parent_folder_id ? String(src.parent_folder_id) : null,
    name: `${String(src.name)} (Copy)`,
    color: String(src.color ?? "indigo-500"),
    isPrivate: Boolean(src.is_private),
    position: Number(src.position ?? 0) + 1,
  });

  const { data: childLists } = await supabase
    .from("lists")
    .select("*")
    .eq("folder_id", folderId)
    .is("deleted_at", null);

  for (const listRow of rows<AnyRow>(childLists)) {
    await createListInHierarchy({
      spaceId: String(listRow.space_id),
      folderId: created.id,
      name: String(listRow.name),
      isPrivate: Boolean(listRow.is_private),
      priority: String(listRow.priority ?? ""),
      info: String(listRow.info ?? ""),
      color: String(listRow.color ?? ""),
    });
  }

  return created;
}

export async function archiveFolder(folderId: string) {
  const supabase = createClient();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("folders")
    .update({ archived_at: now })
    .eq("id", folderId);
  assertOk(error, "Could not archive folder.");
}

export async function softDeleteFolder(folderId: string) {
  const supabase = createClient();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("folders")
    .update({ deleted_at: now })
    .eq("id", folderId);
  assertOk(error, "Could not move folder to trash.");
}

export async function restoreFolder(folderId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("folders")
    .update({ archived_at: null, deleted_at: null })
    .eq("id", folderId);
  assertOk(error, "Could not restore folder.");
}

export async function hardDeleteFolder(folderId: string) {
  const supabase = createClient();
  const { error } = await supabase.from("folders").delete().eq("id", folderId);
  assertOk(error, "Could not permanently delete folder.");
}

export async function reorderFolders(
  updates: Array<{ id: string; position: number; parentFolderId?: string | null }>
) {
  const supabase = createClient();
  await Promise.all(
    updates.map((u) => {
      const patch: AnyRow = { position: u.position };
      if (u.parentFolderId !== undefined) patch.parent_folder_id = u.parentFolderId;
      return supabase.from("folders").update(patch).eq("id", u.id);
    })
  );
}

/* -------------------------------------------------------------------------- */
/* Lists (folderless or inside folders, metadata, duplicate, archive/trash)   */
/* -------------------------------------------------------------------------- */

export async function createListInHierarchy(input: {
  spaceId: string;
  folderId?: string | null;
  name: string;
  isPrivate?: boolean;
  priority?: string;
  info?: string;
  color?: string;
  position?: number;
}): Promise<List> {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("lists")
    .insert({
      space_id: input.spaceId,
      folder_id: input.folderId ?? null,
      owner_id: userId,
      name: input.name.trim(),
      is_private: Boolean(input.isPrivate),
      priority: input.priority ?? "",
      info: input.info ?? "",
      color: input.color ?? "",
      position: input.position ?? 0,
    })
    .select("*")
    .single();
  assertOk(error, "Could not create list.");
  return mapList(data as AnyRow);
}

export async function updateListMetadata(
  listId: string,
  patch: {
    name?: string;
    folderId?: string | null;
    ownerId?: string | null;
    priority?: string;
    info?: string;
    color?: string;
    isPrivate?: boolean;
    position?: number;
  }
): Promise<List> {
  await requireCurrentUserId();
  const dbPatch: AnyRow = {};
  if (patch.name !== undefined) dbPatch.name = patch.name.trim();
  if (patch.folderId !== undefined) dbPatch.folder_id = patch.folderId;
  if (patch.ownerId !== undefined) dbPatch.owner_id = patch.ownerId;
  if (patch.priority !== undefined) dbPatch.priority = patch.priority;
  if (patch.info !== undefined) dbPatch.info = patch.info;
  if (patch.color !== undefined) dbPatch.color = patch.color;
  if (patch.isPrivate !== undefined) dbPatch.is_private = patch.isPrivate;
  if (patch.position !== undefined) dbPatch.position = patch.position;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("lists")
    .update(dbPatch)
    .eq("id", listId)
    .select("*")
    .single();
  assertOk(error, "Could not update list.");
  return mapList(data as AnyRow);
}

export async function duplicateList(listId: string): Promise<List> {
  await requireCurrentUserId();
  const supabase = createClient();
  const { data: source, error } = await supabase
    .from("lists")
    .select("*")
    .eq("id", listId)
    .single();
  assertOk(error, "List not found.");
  const src = source as AnyRow;
  return createListInHierarchy({
    spaceId: String(src.space_id),
    folderId: src.folder_id ? String(src.folder_id) : null,
    name: `${String(src.name)} (Copy)`,
    isPrivate: Boolean(src.is_private),
    priority: String(src.priority ?? ""),
    info: String(src.info ?? ""),
    color: String(src.color ?? ""),
    position: Number(src.position ?? 0) + 1,
  });
}

export async function archiveList(listId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("lists")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", listId);
  assertOk(error, "Could not archive list.");
}

export async function softDeleteList(listId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("lists")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", listId);
  assertOk(error, "Could not move list to trash.");
}

export async function restoreList(listId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("lists")
    .update({ archived_at: null, deleted_at: null })
    .eq("id", listId);
  assertOk(error, "Could not restore list.");
}

export async function hardDeleteList(listId: string) {
  const supabase = createClient();
  const { error } = await supabase.from("lists").delete().eq("id", listId);
  assertOk(error, "Could not permanently delete list.");
}

export async function reorderLists(
  updates: Array<{ id: string; position: number; folderId?: string | null }>
) {
  const supabase = createClient();
  await Promise.all(
    updates.map((u) => {
      const patch: AnyRow = { position: u.position };
      if (u.folderId !== undefined) patch.folder_id = u.folderId;
      return supabase.from("lists").update(patch).eq("id", u.id);
    })
  );
}

/* -------------------------------------------------------------------------- */
/* Spaces: duplicate, archive, soft-delete, restore, reorder                  */
/* -------------------------------------------------------------------------- */

export async function duplicateSpace(spaceId: string): Promise<Space> {
  await requireCurrentUserId();
  const supabase = createClient();
  const { data: source, error } = await supabase
    .from("spaces")
    .select("*")
    .eq("id", spaceId)
    .single();
  assertOk(error, "Space not found.");
  const src = source as AnyRow;

  const { data: created, error: createErr } = await supabase
    .from("spaces")
    .insert({
      workspace_id: src.workspace_id,
      name: `${String(src.name)} (Copy)`,
      description: src.description ?? "",
      is_private: Boolean(src.is_private),
      icon_active_color: src.icon_active_color ?? "indigo-500",
      icon_name: src.icon_name ?? "",
      position: Number(src.position ?? 0) + 1,
    })
    .select("*")
    .single();
  assertOk(createErr, "Could not duplicate space.");
  return mapSpace(created as AnyRow);
}

export async function archiveSpace(spaceId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("spaces")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", spaceId);
  assertOk(error, "Could not archive space.");
}

export async function softDeleteSpace(spaceId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("spaces")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", spaceId);
  assertOk(error, "Could not move space to trash.");
}

export async function restoreSpace(spaceId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("spaces")
    .update({ archived_at: null, deleted_at: null })
    .eq("id", spaceId);
  assertOk(error, "Could not restore space.");
}

export async function reorderSpaces(
  updates: Array<{ id: string; position: number }>
) {
  const supabase = createClient();
  await Promise.all(
    updates.map((u) =>
      supabase.from("spaces").update({ position: u.position }).eq("id", u.id)
    )
  );
}

/* -------------------------------------------------------------------------- */
/* Archive & Trash View                                                       */
/* -------------------------------------------------------------------------- */

export interface ArchiveAndTrashBundle {
  spaces: Space[];
  folders: Folder[];
  lists: List[];
  tasks: Task[];
}

export async function listArchiveAndTrash(
  workspaceId: string
): Promise<ArchiveAndTrashBundle> {
  if (!workspaceId) return { spaces: [], folders: [], lists: [], tasks: [] };
  const supabase = createClient();

  const [spacesRes, foldersRes, listsRes, tasksRes] = await Promise.all([
    supabase
      .from("spaces")
      .select("*")
      .eq("workspace_id", workspaceId)
      .or("archived_at.not.is.null,deleted_at.not.is.null"),
    supabase
      .from("folders")
      .select("*, spaces!inner(workspace_id)")
      .eq("spaces.workspace_id", workspaceId)
      .or("archived_at.not.is.null,deleted_at.not.is.null"),
    supabase
      .from("lists")
      .select("*, spaces!inner(workspace_id)")
      .eq("spaces.workspace_id", workspaceId)
      .or("archived_at.not.is.null,deleted_at.not.is.null"),
    supabase
      .from("tasks")
      .select("*, lists!tasks_list_id_fkey!inner(space_id, spaces!inner(workspace_id))")
      .eq("lists.spaces.workspace_id", workspaceId)
      .or("archived_at.not.is.null,deleted_at.not.is.null"),
  ]);

  assertOk(spacesRes.error, "Could not load archived spaces.");
  assertOk(foldersRes.error, "Could not load archived folders.");
  assertOk(listsRes.error, "Could not load archived lists.");
  assertOk(tasksRes.error, "Could not load archived tasks.");

  return {
    spaces: rows(spacesRes.data).map(mapSpace),
    folders: rows(foldersRes.data).map(mapFolder),
    lists: rows(listsRes.data).map(mapList),
    tasks: rows(tasksRes.data).map((r) => mapTask(r)),
  };
}

/* -------------------------------------------------------------------------- */
/* Favorites, Recents & Custom Sidebar Sections                               */
/* -------------------------------------------------------------------------- */

export async function getFavorites(workspaceId: string): Promise<FavoriteItem[]> {
  if (!workspaceId) return [];
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("favorites")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load favorites.");
  return rows(data).map(mapFavorite);
}

export async function toggleFavorite(input: {
  workspaceId: string;
  entityType: HierarchyEntityType;
  entityId: string;
  label: string;
}): Promise<boolean> {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data: existing } = await supabase
    .from("favorites")
    .select("id")
    .eq("workspace_id", input.workspaceId)
    .eq("user_id", userId)
    .eq("entity_type", input.entityType)
    .eq("entity_id", input.entityId)
    .maybeSingle();

  if (existing?.id) {
    const { error } = await supabase
      .from("favorites")
      .delete()
      .eq("id", existing.id);
    assertOk(error, "Could not remove favorite.");
    return false;
  }

  const { error } = await supabase.from("favorites").insert({
    workspace_id: input.workspaceId,
    user_id: userId,
    entity_type: input.entityType,
    entity_id: input.entityId,
    label: input.label,
  });
  assertOk(error, "Could not add favorite.");
  return true;
}

export async function getRecents(workspaceId: string): Promise<RecentItem[]> {
  if (!workspaceId) return [];
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("recents")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .order("visited_at", { ascending: false })
    .limit(12);
  assertOk(error, "Could not load recents.");
  return rows(data).map(mapRecent);
}

export async function recordRecent(input: {
  workspaceId: string;
  entityType: HierarchyEntityType;
  entityId: string;
  label: string;
}) {
  if (!input.workspaceId || !input.entityId) return;
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("recents").upsert(
    {
      workspace_id: input.workspaceId,
      user_id: userId,
      entity_type: input.entityType,
      entity_id: input.entityId,
      label: input.label,
      visited_at: new Date().toISOString(),
    },
    { onConflict: "user_id,workspace_id,entity_type,entity_id" }
  );
  assertOk(error, "Could not record recent item.");
}

export async function getSidebarSections(
  workspaceId: string
): Promise<SidebarSection[]> {
  if (!workspaceId) return [];
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data: sections, error } = await supabase
    .from("sidebar_sections")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load sidebar sections.");

  const sectionIds = rows<AnyRow>(sections).map((s) => String(s.id));
  const itemsBySection = new Map<string, SidebarSectionItem[]>();

  if (sectionIds.length > 0) {
    const { data: items, error: itemsErr } = await supabase
      .from("sidebar_section_items")
      .select("*")
      .in("section_id", sectionIds)
      .order("position", { ascending: true });
    assertOk(itemsErr, "Could not load sidebar section items.");
    for (const item of rows<AnyRow>(items)) {
      const sid = String(item.section_id);
      const list = itemsBySection.get(sid) ?? [];
      list.push({
        id: String(item.id),
        sectionId: sid,
        entityType: String(item.entity_type) as "space" | "folder" | "list",
        entityId: String(item.entity_id),
        position: Number(item.position ?? 0),
      });
      itemsBySection.set(sid, list);
    }
  }

  return rows<AnyRow>(sections).map((s) =>
    mapSidebarSection(s, itemsBySection.get(String(s.id)) ?? [])
  );
}

export async function createSidebarSection(
  workspaceId: string,
  name: string
): Promise<SidebarSection> {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sidebar_sections")
    .insert({
      workspace_id: workspaceId,
      user_id: userId,
      name: name.trim(),
    })
    .select("*")
    .single();
  assertOk(error, "Could not create sidebar section.");
  return mapSidebarSection(data as AnyRow, []);
}

export async function updateSidebarSection(
  sectionId: string,
  patch: { name?: string; isCollapsed?: boolean; position?: number }
) {
  const dbPatch: AnyRow = {};
  if (patch.name !== undefined) dbPatch.name = patch.name.trim();
  if (patch.isCollapsed !== undefined) dbPatch.is_collapsed = patch.isCollapsed;
  if (patch.position !== undefined) dbPatch.position = patch.position;

  const supabase = createClient();
  const { error } = await supabase
    .from("sidebar_sections")
    .update(dbPatch)
    .eq("id", sectionId);
  assertOk(error, "Could not update sidebar section.");
}

export async function deleteSidebarSection(sectionId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("sidebar_sections")
    .delete()
    .eq("id", sectionId);
  assertOk(error, "Could not delete sidebar section.");
}

export async function assignToSidebarSection(
  sectionId: string,
  entityType: "space" | "folder" | "list",
  entityId: string
) {
  const supabase = createClient();
  const { error } = await supabase.from("sidebar_section_items").upsert(
    { section_id: sectionId, entity_type: entityType, entity_id: entityId },
    { onConflict: "section_id,entity_type,entity_id" }
  );
  assertOk(error, "Could not pin item to section.");
}

export async function removeFromSidebarSection(itemId: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("sidebar_section_items")
    .delete()
    .eq("id", itemId);
  assertOk(error, "Could not remove item from section.");
}
