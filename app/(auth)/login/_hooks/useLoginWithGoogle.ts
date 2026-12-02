"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { friendlyErrorMessage } from "@/lib/supabase/auth";

function useLoginWithGoogle() {
  const [error, setError] = useState("");

  const handleLoginWithGoogle = async () => {
    setError("");
    try {
      const supabase = createClient();
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (oauthError) throw oauthError;
    } catch (err: unknown) {
      setError(friendlyErrorMessage(err));
    }
  };

  return { handleLoginWithGoogle, error };
}

export default useLoginWithGoogle;
