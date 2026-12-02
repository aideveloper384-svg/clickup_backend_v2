import { getMemberships } from "@/lib/supabase/data";
import type { UserAssociation } from "../types";

export const getUserAssociation = async (
  userId?: string
): Promise<UserAssociation | undefined> => {
  const memberships = await getMemberships(userId);
  return memberships[0];
};
