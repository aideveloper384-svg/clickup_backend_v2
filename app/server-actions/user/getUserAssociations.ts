import { getTaskAssigneeAssociations } from "@/lib/supabase/data";

export const getUserAssociations = async (userId: string) =>
  getTaskAssigneeAssociations(userId);
