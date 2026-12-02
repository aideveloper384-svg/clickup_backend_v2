import { getSubTasksForTask } from "@/lib/supabase/data";

export const getSubTasks = async (
  _userId: string,
  _workspaceId: string,
  _projectId: string,
  taskId: string
) => getSubTasksForTask(taskId);
