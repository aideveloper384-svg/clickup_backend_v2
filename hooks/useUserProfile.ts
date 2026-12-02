"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getOwnProfile } from "@/lib/supabase/data";
import { friendlyErrorMessage } from "@/lib/supabase/auth";

interface UserProfileData {
  signUpFullName: string;
  signUpEmail: string;
  uid: string;
  createdAt: string;
}

interface AuthUserView {
  id: string;
  email: string;
}

interface UseUserProfileReturn {
  user: AuthUserView | null;
  userData: UserProfileData | null;
  loading: boolean;
  error: string | null;
}

export function useUserProfile(): UseUserProfileReturn {
  const [user, setUser] = useState<AuthUserView | null>(null);
  const [userData, setUserData] = useState<UserProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (userId: string | null, email: string) => {
    if (!userId) {
      setUser(null);
      setUserData(null);
      setLoading(false);
      return;
    }

    setUser({ id: userId, email });
    setError(null);
    try {
      const profile = await getOwnProfile();
      if (profile) {
        setUserData({
          signUpFullName: profile.signUpFullName,
          signUpEmail: profile.signUpEmail || email,
          uid: profile.id,
          createdAt: new Date(0).toISOString(),
        });
      } else {
        setError("Your profile has not been initialized yet.");
      }
    } catch (err: unknown) {
      setError(friendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    const handle = (userId: string | null, email: string) => {
      if (!active) return;
      void load(userId, email);
    };

    supabase.auth
      .getUser()
      .then(({ data }) => handle(data.user?.id ?? null, data.user?.email ?? ""))
      .catch(() => handle(null, ""));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      handle(session?.user?.id ?? null, session?.user?.email ?? "");
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [load]);

  return { user, userData, loading, error };
}
