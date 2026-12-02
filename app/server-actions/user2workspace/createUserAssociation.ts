import { createClient } from "@/lib/supabase/client";
import { requireCurrentUserId } from "@/lib/supabase/auth";
import { roleToDb } from "@/lib/supabase/mappers";
import type { Role, User, UserAssociation, Workspace } from "../types";

/**
 * Legacy membership-create wrapper. RLS permits INSERT only to workspace
 * admins; no browser caller can derive identity from the supplied user id for
 * self-service actions. Bootstrap and invitations use secured RPCs/policies.
 */
export const createUserAssociation = async (
  userId: User["id"],
  workspaceId: Workspace["id"],
  role: Role
) => {
  await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("workspace_members")
    .insert({
      workspace_id: workspaceId,
      user_id: userId,
      role: roleToDb(role),
    })
    .select("id, workspace_id, user_id, role, joined_at")
    .single();
  if (error) throw new Error(error.message || "Could not add the member.");
  return {
    id: String(data.id),
    workspaceId: String(data.workspace_id),
    userId: String(data.user_id),
    role,
  } as Partial<UserAssociation>;
};
