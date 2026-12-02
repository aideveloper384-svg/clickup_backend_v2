"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type SharedDoc = {
  title?: string;
  pages?: { id: string; title: string; bodyText: string }[];
};

export default function SharedDocPage() {
  const params = useParams();
  const token = typeof params.token === "string" ? params.token : "";
  const [payload, setPayload] = useState<SharedDoc | null>(null);
  useEffect(() => {
    if (!token) return;
    const supabase = createClient();
    void supabase.rpc("read_shared_doc", { p_token: token }).then(({ data }) => {
      setPayload((data as SharedDoc | null) ?? null);
    });
  }, [token]);
  if (!payload) return <main className="p-6 text-sm">This shared doc is unavailable.</main>;
  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-lg font-semibold">{payload.title}</h1>
      {(payload.pages ?? []).map((page) => (
        <section key={page.id} className="mt-3">
          <h2 className="text-sm font-semibold">{page.title}</h2>
          <p className="text-sm">{page.bodyText}</p>
        </section>
      ))}
    </main>
  );
}
