import { createNewWorkspace } from "@/lib/supabase/data";
import type { Workspace } from "../types";

export const createWorkspace = async (
  name: Workspace["name"],
  description: Workspace["description"]
): Promise<{ id: string }> => {
  const workspace = await createNewWorkspace(name, description);
  return { id: workspace.id };
};
