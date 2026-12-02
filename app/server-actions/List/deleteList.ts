import { deleteExistingList } from "@/lib/supabase/data";

export const deleteList = async (
  workspaceId: string,
  listId: string,
  spaceId: string
) => deleteExistingList(workspaceId, listId, spaceId);
