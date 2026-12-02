import { getMembershipsForWorkspace } from "@/lib/supabase/data";
import type { UserAssociation } from "../types";

export default async function getUsersAssociatedToWorkspace(
  workspaceId: string
): Promise<UserAssociation[]> {
  return getMembershipsForWorkspace(workspaceId);
}
