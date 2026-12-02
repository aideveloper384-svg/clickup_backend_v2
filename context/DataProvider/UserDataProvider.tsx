"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createClient } from "@/lib/supabase/client";
import { useUsersUpdateUser } from "@/hooks/useUsersUpdateUser";
import { Timestamp } from "@/lib/timestamp";

interface UserContextProps {
  userId: string;
  setUserId: (id: string) => void;
}

const UserContext = createContext<UserContextProps | undefined>(undefined);

export const UserProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [userId, setUserId] = useState<string>("");
  const [lastUpdate, setLastUpdate] = useState<number>(0);
  const userIdRef = useRef<string>("");
  const lastUpdateRef = useRef<number>(0);
  const { mutate } = useUsersUpdateUser();

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    const applyUser = (id: string | null) => {
      if (!active) return;
      const next = id ?? "";
      userIdRef.current = next;
      setUserId(next);
    };

    supabase.auth
      .getUser()
      .then(({ data }) => applyUser(data.user?.id ?? null))
      .catch(() => applyUser(null));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      applyUser(session?.user?.id ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const updateLastActive = () => {
      const now = Date.now();
      const id = userIdRef.current;
      const interval = 5 * 60 * 1000;

      if (id && now - lastUpdateRef.current >= interval) {
        lastUpdateRef.current = now;
        setLastUpdate(now);
        mutate({ userId: id, userLastActive: Timestamp.now() });
      }
    };

    document.addEventListener("click", updateLastActive);
    return () => document.removeEventListener("click", updateLastActive);
  }, [mutate]);

  return (
    <UserContext.Provider value={{ userId, setUserId }}>
      {children}
    </UserContext.Provider>
  );
};

export const useUser = (): UserContextProps => {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error("useUser must be used within a UserProvider");
  }
  return context;
};
