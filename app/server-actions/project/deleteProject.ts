import { deleteExistingSpace } from "@/lib/supabase/data";

export const deleteProject = async (
  _userId: string,
  workspaceId: string,
  projectId: string
) => deleteExistingSpace(workspaceId, projectId);
