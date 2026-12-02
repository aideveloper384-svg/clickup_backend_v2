import { updateMembership } from "@/lib/supabase/data";
import type { Role, User, UserAssociation } from "../types";

export const updateUserAssociation = async (
  id: UserAssociation["id"],
  role?: Role,
  _userEmail?: User["signUpEmail"],
  _userFullName?: User["signUpFullName"],
  _userId?: User["userId"]
) => {
  void _userEmail;
  void _userFullName;
  void _userId;
  return updateMembership(id, role);
};
