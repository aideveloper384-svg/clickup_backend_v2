import { getMemberships } from "@/lib/supabase/data";
import { getOwnProfile } from "@/lib/supabase/data";
import type { UserAssociation } from "../types";

/** Invited users are linked by the bootstrap RPC, not by email-keyed records. */
export const getUserAssociationByEmail = async (
  userEmail: string
): Promise<UserAssociation | undefined> => {
  const profile = await getOwnProfile();
  if (!profile || profile.signUpEmail.toLowerCase() !== userEmail.trim().toLowerCase()) {
    return undefined;
  }
  const memberships = await getMemberships(profile.id);
  return memberships[0];
};
