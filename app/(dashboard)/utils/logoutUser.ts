import { createClient } from "@/lib/supabase/client";

export const logoutUser = async () => {
  const supabase = createClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
};
