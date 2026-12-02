import { updateOwnProfile } from "@/lib/supabase/data";
import type { User } from "../types";

export const updateUser = async (
  userId: string,
  userLastActive?: User["lastActive"],
  userFullName?: User["signUpFullName"],
  activeWorkspace?: User["activeWorkspace"]
) =>
  updateOwnProfile({
    userId,
    lastActive: userLastActive,
    fullName: userFullName,
    activeWorkspace,
  });
