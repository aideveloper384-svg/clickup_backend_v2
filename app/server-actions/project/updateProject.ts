import { updateExistingSpace } from "@/lib/supabase/data";

export const updateProject = async (
  _userId: string,
  workspaceId: string,
  projectId: string,
  projectName: string
) => updateExistingSpace(workspaceId, projectName, projectId, false);
