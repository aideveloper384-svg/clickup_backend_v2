"use client";

import useCurrentAuthUser from "@/hooks/useCurrentAuthUser";

/** Current Supabase Auth state for dashboard components. */
export const useAuth = () => {
  const { user, loading } = useCurrentAuthUser();
  return { user, loading };
};
