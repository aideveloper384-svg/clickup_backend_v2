import { updateExistingList } from "@/lib/supabase/data";

export const updateList = async (
  workspaceId: string,
  listName: string,
  spaceId: string,
  isPrivate: boolean,
  listId: string
) => updateExistingList(workspaceId, listName, spaceId, isPrivate, listId);
