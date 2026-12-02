"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { bootstrapCurrentUser, friendlyErrorMessage } from "@/lib/supabase/auth";
import type { LoginInputs } from "../page";

function safeNext(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\]/.test(value)) {
    return null;
  }
  return value;
}

function useLoginHandler() {
  const [loginError, setLoginError] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const router = useRouter();

  const handleLogin = async (data: LoginInputs) => {
    setLoginError("");
    setIsLoggingIn(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: data.login.trim().toLowerCase(),
        password: data.password,
      });
      if (error) throw error;

      const result = await bootstrapCurrentUser();
      const activeWorkspace =
        (result.active_workspace?.id as string | undefined) ??
        (result.workspace?.id as string | undefined);
      const next =
        typeof window === "undefined"
          ? null
          : safeNext(new URLSearchParams(window.location.search).get("next"));
      router.push(next ?? (activeWorkspace ? `/${activeWorkspace}/home` : "/"));
      router.refresh();
    } catch (err: unknown) {
      const message = friendlyErrorMessage(err).toLowerCase();
      if (message.includes("invalid login credentials")) {
        setLoginError("Invalid email or password.");
      } else if (message.includes("email not confirmed")) {
        setLoginError("Please confirm your email before signing in.");
      } else {
        setLoginError(friendlyErrorMessage(err));
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  return {
    isLoggingIn,
    loginError,
    setLoginError,
    loginEmail,
    setLoginEmail,
    loginPassword,
    setLoginPassword,
    handleLogin,
  };
}

export default useLoginHandler;
