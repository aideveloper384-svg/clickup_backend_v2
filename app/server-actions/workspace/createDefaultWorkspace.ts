import { bootstrapCurrentUser } from "@/lib/supabase/auth";

/** Idempotent bootstrap wrapper; ignores any caller-supplied user id. */
export const createDefaultWorkspace = async (_userId?: string) => {
  void _userId;
  const result = await bootstrapCurrentUser();
  return result.workspace;
};
