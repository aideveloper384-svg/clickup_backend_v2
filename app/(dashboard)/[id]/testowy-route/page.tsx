"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import useCurrentAuthUser from "@/hooks/useCurrentAuthUser";

import ModalEditTask from "../home/components/ModalEditTask/ModalEditTask";

interface UserHomeProps {
  params: Promise<{ id: string; name: string; desc: string }>;
}

const UserHomePage: React.FC<UserHomeProps> = ({ params }) => {
  const router = useRouter();
  const { userId, loading } = useCurrentAuthUser();

  useEffect(() => {
    if (loading) return;
    // The legacy route treated the first path segment as the signed-in user id.
    // Authorization is now enforced by Supabase Auth and RLS; keep the same
    // redirect behaviour for sessions that do not match.
    if (!userId) router.push("/login");
  }, [userId, loading, params, router]);

  return <ModalEditTask />;
};

export default UserHomePage;
