import { getWorkspaceProfiles } from "@/lib/supabase/data";
import type { User } from "../types";

export const getUsersForWorkspace = async (
  workspaceId: string
): Promise<User[]> => getWorkspaceProfiles(workspaceId);
