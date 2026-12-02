import { createNewList } from "@/lib/supabase/data";

export const createList = async (
  workspaceId: string,
  listName: string,
  spaceId: string,
  isPrivate: boolean
): Promise<{ id: string }> =>
  createNewList(workspaceId, listName, spaceId, isPrivate);
