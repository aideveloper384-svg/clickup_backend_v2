import { deleteExistingTask } from "@/lib/supabase/data";

/** Legacy wrapper. Authorization is enforced by RLS, not by path parameters. */
export const deleteTask = async (
  _userId: string,
  _workspaceId: string,
  _projectId: string,
  selectedTaskId: string
) => deleteExistingTask(selectedTaskId);
