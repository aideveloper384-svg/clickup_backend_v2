import { getWorkspaceProfiles } from "@/lib/supabase/data";
import type { User } from "../types";

export default async function getUsersAssignedToWorkspace(
  workspaceId: string
): Promise<User[]> {
  return getWorkspaceProfiles(workspaceId);
}
