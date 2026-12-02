import { deleteExistingSpace } from "@/lib/supabase/data";

export const deleteSpace = async (workspaceId: string, spaceId: string) =>
  deleteExistingSpace(workspaceId, spaceId);
