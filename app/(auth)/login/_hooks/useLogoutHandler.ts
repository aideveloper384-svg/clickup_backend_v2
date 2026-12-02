"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";

function useLogoutHandler() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const handleLogout = async () => {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      queryClient.clear();
      router.push("/login");
      router.refresh();
    } catch (err: unknown) {
      console.error("Error logging out:", err);
    }
  };

  return { handleLogout };
}

export default useLogoutHandler;
