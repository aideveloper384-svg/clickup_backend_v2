import { getTaskAtLocation } from "@/lib/supabase/data";
import type { Task } from "../types";

export type TaskLocation = {
  workspaceId: string;
  spaceId: string;
  listId: string;
  taskId: string;
};

export const getCurrentTaskData = async (
  location: TaskLocation
): Promise<Task | null> =>
  (await getTaskAtLocation(
    location.workspaceId,
    location.spaceId,
    location.listId,
    location.taskId
  )) ?? null;
