import { createNewTask } from "@/lib/supabase/data";
import type { Task } from "../types";

/** Legacy wrapper. The caller-supplied user id is ignored; auth.uid() is used. */
export const addNewTask = async (
  formData: Task,
  _userId: string,
  workspaceId: string,
  projectId: string
) => createNewTask(formData, workspaceId, "", projectId);
