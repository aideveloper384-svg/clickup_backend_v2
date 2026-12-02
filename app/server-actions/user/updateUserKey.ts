/**
 * Legacy profile key migration is no longer needed: Supabase Auth is the
 * single source of identity and public.profiles.id is auth.users.id.
 */
export const updateUserKey = async () => ({
  success: true,
  message: "No key migration is required with Supabase Auth.",
});
