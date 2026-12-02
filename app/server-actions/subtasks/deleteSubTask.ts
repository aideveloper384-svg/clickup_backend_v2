import { deleteExistingSubTask } from "@/lib/supabase/data";

export const deleteSubTask = async (
  _userId: string,
  _workspaceId: string,
  _projectId: string,
  _taskId: string,
  selectedSubTaskId: string
) => deleteExistingSubTask(selectedSubTaskId);
