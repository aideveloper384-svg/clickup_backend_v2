"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function SharedViewPage() {
  const params = useParams();
  const token = typeof params.token === "string" ? params.token : "";
  const [payload, setPayload] = useState<{ name?: string; tasks?: { id: string; taskName: string }[] } | null>(null);

  useEffect(() => {
    if (!token) return;
    const supabase = createClient();
    void supabase.rpc("read_shared_view", { p_token: token }).then(({ data }) => {
      setPayload((data as { name?: string; tasks?: { id: string; taskName: string }[] } | null) ?? null);
    });
  }, [token]);

  if (!payload) {
    return <main className="p-6 text-sm text-cu-text">This shared view is unavailable.</main>;
  }

  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-lg font-semibold">{payload.name}</h1>
      <ul className="mt-3 space-y-1 text-sm">
        {(payload.tasks ?? []).map((task) => (
          <li key={task.id}>{task.taskName}</li>
        ))}
      </ul>
    </main>
  );
}
