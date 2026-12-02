import { updateExistingSubTask } from "@/lib/supabase/data";

export const updateSubTask = async (
  _userId: string,
  _workspaceId: string,
  _projectId: string,
  _taskId: string,
  selectedSubTaskId: string,
  subTaskName: string,
  subTaskStatus: string,
  dueDate: Date | null,
  assignees: string,
  timeEstimate: string,
  priority: string,
  details: string
) =>
  updateExistingSubTask(selectedSubTaskId, {
    subTaskName,
    subTaskStatus,
    dueDate,
    assignees,
    timeEstimate,
    priority,
    details,
  });
