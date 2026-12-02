import { removeMembershipByUserId } from "@/lib/supabase/data";
import type { UserAssociation } from "../types";

export const deleteUserAssociationByUserId = async (
  userId: UserAssociation["userId"]
) => removeMembershipByUserId(userId);
