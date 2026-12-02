import { createNewTask } from "@/lib/supabase/data";
import type { Task } from "../types";

export const createTask = async (
  formData: Task,
  workspaceId: string,
  spaceId: string,
  listId: string
): Promise<{ id: string }> =>
  createNewTask(formData, workspaceId, spaceId, listId);
