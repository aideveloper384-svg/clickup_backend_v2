import { getSpaces as loadSpaces } from "@/lib/supabase/data";
import type { Space } from "../types";

export const getSpaces = async (workspaceId: string): Promise<Space[]> =>
  loadSpaces(workspaceId);
