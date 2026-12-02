"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { bootstrapCurrentUser, friendlyErrorMessage } from "@/lib/supabase/auth";
import type { SignupInputs } from "../page";

export const useSignUpHandler = () => {
  const [signUpFullName, setSignUpFullName] = useState("");
  const [signUpEmail, setSignUpEmail] = useState("");
  const [signUpPassword, setSignUpPassword] = useState("");
  const [signUpError, setSignUpError] = useState("");
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [signUpSuccess, setSignUpSuccess] = useState("");
  const router = useRouter();

  const handleRegister = async (data: SignupInputs) => {
    setSignUpError("");
    setSignUpSuccess("");
    setIsSigningUp(true);

    try {
      const supabase = createClient();
      const origin = window.location.origin;
      const email = data.login.trim().toLowerCase();

      const { data: result, error } = await supabase.auth.signUp({
        email,
        password: data.password,
        options: {
          data: { full_name: data.fullName.trim() },
          emailRedirectTo: `${origin}/auth/confirm`,
        },
      });
      if (error) throw error;

      if (result.session) {
        // Confirmation is disabled: a session exists immediately.
        const bootstrap = await bootstrapCurrentUser();
        const workspaceId =
          (bootstrap.active_workspace?.id as string | undefined) ??
          (bootstrap.workspace?.id as string | undefined);
        setSignUpSuccess("Account created successfully!");
        router.push(workspaceId ? `/${workspaceId}/home` : "/");
        router.refresh();
      } else {
        setSignUpSuccess(
          "Check your email to confirm your address, then sign in."
        );
      }
    } catch (err: unknown) {
      setSignUpError(friendlyErrorMessage(err));
    } finally {
      setIsSigningUp(false);
    }
  };

  return {
    signUpFullName,
    setSignUpFullName,
    isSigningUp,
    signUpEmail,
    setSignUpEmail,
    signUpPassword,
    setSignUpPassword,
    signUpError,
    setSignUpError,
    signUpSuccess,
    handleRegister,
  };
};
