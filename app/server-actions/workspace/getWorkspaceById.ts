import { getWorkspace } from "@/lib/supabase/data";
import type { Workspace } from "../types";

export const getWorkspaceById = async (
  workspaceId: Workspace["id"]
): Promise<Workspace | undefined> => getWorkspace(workspaceId);
