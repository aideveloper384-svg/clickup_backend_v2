import { addNewSubTask as insertSubtask } from "@/lib/supabase/data";

export const addSubTask = async (
  _userId: string,
  _workspaceId: string,
  _projectId: string,
  taskId: string,
  subTaskName: string,
  subTaskStatus: string,
  dueDate: Date | null,
  assignees: string,
  timeEstimate: string,
  priority: string,
  details: string
) =>
  insertSubtask({
    taskId,
    subTaskName,
    subTaskStatus,
    dueDate,
    assignees,
    timeEstimate,
    priority,
    details,
  });
