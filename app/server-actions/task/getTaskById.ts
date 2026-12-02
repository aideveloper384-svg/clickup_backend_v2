import { getTaskAtLocation } from "@/lib/supabase/data";
import type { Task } from "../types";

export const getTaskById = async (
  workspaceId: string,
  spaceId: string,
  listId: string,
  taskId: string
): Promise<Task | undefined> =>
  getTaskAtLocation(workspaceId, spaceId, listId, taskId);
