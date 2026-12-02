import { getCurrentUserId } from "@/lib/supabase/auth";
import { upsertOwnProfile } from "@/lib/supabase/data";
import type { User } from "../types";

/** Legacy compatibility wrapper. Identity is always taken from Supabase Auth. */
export const createUser = async (
  signUpFullName: string,
  signUpEmail: string,
  userId?: string,
  activeWorkspace?: User["activeWorkspace"]
): Promise<User | undefined> => {
  const currentUserId = await getCurrentUserId();
  if (!currentUserId) throw new Error("You must be signed in to create a profile.");
  if (userId && userId !== currentUserId) {
    throw new Error("You can only create your own profile.");
  }
  return upsertOwnProfile({
    fullName: signUpFullName,
    email: signUpEmail,
    activeWorkspace,
  });
};
