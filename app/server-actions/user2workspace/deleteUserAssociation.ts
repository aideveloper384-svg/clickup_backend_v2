import { removeMembership } from "@/lib/supabase/data";

export const deleteUserAssociation = async (associationId: string) =>
  removeMembership(associationId);
