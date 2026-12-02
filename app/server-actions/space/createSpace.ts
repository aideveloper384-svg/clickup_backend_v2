import { createNewSpace } from "@/lib/supabase/data";
import type { NewDefaultSpace } from "../types";

export const createSpace = async (
  formData: NewDefaultSpace,
  workspaceId: string
): Promise<{ id: string }> => createNewSpace(formData, workspaceId);
