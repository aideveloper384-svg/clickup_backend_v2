import { getOwnProfile } from "@/lib/supabase/data";
import type { User } from "../types";

/** Only the signed-in user's own normalized email can be looked up directly. */
export const getUserByEmail = async (
  signUpEmail: string
): Promise<User | null> => {
  const profile = await getOwnProfile();
  if (
    profile &&
    profile.signUpEmail.toLowerCase() === signUpEmail.trim().toLowerCase()
  ) {
    return profile;
  }
  return null;
};
