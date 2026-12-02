import { assignUserToTask } from "@/lib/supabase/data";
import type { User, Workspace } from "../types";

export const createUserAssociationToTask = async (
  _userId: User["id"],
  spaceId: string,
  listId: string,
  taskId: Workspace["id"]
) => assignUserToTask(_userId, spaceId, listId, taskId);
