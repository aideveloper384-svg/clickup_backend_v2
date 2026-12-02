import { getTasksByList } from "@/lib/supabase/data";
import type { Task } from "../types";

export const getTasks = async (
  workspaceId: string,
  spaceId: string,
  listId: string
): Promise<Task[]> => getTasksByList(workspaceId, spaceId, listId);
