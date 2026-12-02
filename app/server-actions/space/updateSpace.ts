import { updateExistingSpace } from "@/lib/supabase/data";

export const updateSpace = async (
  workspaceId: string,
  spaceName: string,
  spaceId: string,
  isPrivate: boolean
) => updateExistingSpace(workspaceId, spaceName, spaceId, isPrivate);
