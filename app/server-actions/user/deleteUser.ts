import { createClient } from "@/lib/supabase/client";
import { requireCurrentUserId } from "@/lib/supabase/auth";

/**
 * Supabase Auth owns account identity. A browser client cannot delete an auth
 * user with a publishable key, so this legacy helper only removes the signed-in
 * user's application profile; RLS cascades handle dependent records.
 */
export const deleteCurrentUserProfile = async (_userId?: string) => {
  void _userId;
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("profiles").delete().eq("id", userId);
  if (error) throw new Error(error.message || "Could not remove the profile.");
};
