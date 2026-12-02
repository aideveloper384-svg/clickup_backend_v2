import { getWorkspaces } from "@/lib/supabase/data";
import type { User, Workspace } from "../types";

/** The signed-in user is derived from the session, not from the argument. */
export const getWorkspacesForUser = async (
  _userId?: User["id"]
): Promise<Workspace[]> => {
  void _userId;
  return getWorkspaces();
};
