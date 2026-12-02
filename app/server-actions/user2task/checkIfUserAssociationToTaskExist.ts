import { unassignCurrentUserFromTask } from "@/lib/supabase/data";

export const checkIfUserAssociationToTaskExist = async (
  userId: string,
  taskId: string
) => unassignCurrentUserFromTask(userId, taskId);
