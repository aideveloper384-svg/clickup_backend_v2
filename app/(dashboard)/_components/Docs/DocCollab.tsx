"use client";

import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { applyLocalText, base64ToBytes, bytesToBase64, diffText, MEETING_TEMPLATE } from "@/lib/docs/collab";
import { createClient } from "@/lib/supabase/client";
import { listWorkspaceProfiles } from "@/lib/supabase/data";
import { useCurrentAuthUser } from "@/hooks/useCurrentAuthUser";
import { appendYjsUpdate, listCollabVersions, listYjsUpdates, saveCollabSnapshot } from "@/lib/supabase/collabDocs";

type Peer = { userId: string; name: string; caret: number };
type VersionRow = { id: string; body: string; createdAt: string };

export default function DocCollab({
  pageId,
  workspaceId,
  canEdit,
  docKind,
}: {
  pageId: string;
  workspaceId: string;
  canEdit: boolean;
  docKind: string;
}) {
  const { userId } = useCurrentAuthUser();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [connected, setConnected] = useState(true);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const textRef = useRef("");
  const docRef = useRef<Y.Doc | null>(null);
  const pageRef = useRef(pageId);
  const nameRef = useRef("Teammate");
  const caretRef = useRef(0);
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const pullRef = useRef<() => Promise<void>>(async () => undefined);
  const connectRef = useRef<() => Promise<void>>(async () => undefined);
  const timerRef = useRef(0);
  const people = useQuery({
    queryKey: ["docCollabPeople", workspaceId],
    queryFn: () => listWorkspaceProfiles(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const viewerName = people.data?.find((person) => person.id === userId)?.signUpFullName || "Teammate";
  nameRef.current = viewerName;
  pageRef.current = pageId;

  const setCollabText = (value: string) => {
    textRef.current = value;
    setText(value);
  };

  const refreshVersions = () => {
    if (!pageId) return;
    void listCollabVersions(pageId).then(setVersions).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load history."));
  };

  useEffect(() => {
    if (!pageId) return;
    const supabase = createClient();
    const doc = new Y.Doc();
    docRef.current = doc;
    let active = true;
    let timer = 0;
    const publish = (update: Uint8Array, origin: unknown) => {
      if (origin !== "local" || !pageRef.current) return;
      void appendYjsUpdate(pageRef.current, bytesToBase64(update)).catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : "Could not append the update.");
      });
    };
    const show = () => {
      const next = doc.getText("body").toString();
      if (next !== textRef.current) setCollabText(next);
    };
    doc.on("update", publish);
    const load = async () => {
      const rows = await listYjsUpdates(pageId);
      if (!active || docRef.current !== doc) return;
      for (const row of rows) Y.applyUpdate(doc, base64ToBytes(row.updateB64), "load");
      if (docKind === "meeting_notes" && doc.getText("body").toString() === "" && canEdit) {
        doc.transact(() => applyLocalText(doc.getText("body"), MEETING_TEMPLATE), "local");
      }
      show();
      refreshVersions();
    };
    const pull = async () => {
      const rows = await listYjsUpdates(pageId);
      if (!active || docRef.current !== doc) return;
      for (const row of rows) Y.applyUpdate(doc, base64ToBytes(row.updateB64), "remote");
      show();
    };
    pullRef.current = pull;
    const track = async () => {
      const channel = channelRef.current;
      if (!channel || !userId) return;
      await channel.track({ userId, name: nameRef.current, caret: caretRef.current });
    };
    const readPeers = () => {
      const channel = channelRef.current;
      if (!channel) return;
      const state = channel.presenceState() as Record<string, Peer[]>;
      const next = Object.values(state).flat().filter((peer) => peer.userId && peer.userId !== userId);
      setPeers(next);
    };
    const connect = async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      if (data.session?.access_token) await supabase.realtime.setAuth(data.session.access_token);
      if (!active) return;
      const channel = supabase.channel(`doc-page-${pageId}`, { config: { presence: { key: userId || pageId } } });
      if (channelRef.current) void supabase.removeChannel(channelRef.current);
      channelRef.current = channel;
      channel
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "doc_yjs_updates", filter: `page_id=eq.${pageId}` }, (payload) => {
          const encoded = String((payload.new as { update_b64?: string }).update_b64 ?? "");
          if (!encoded) return;
          Y.applyUpdate(doc, base64ToBytes(encoded), "remote");
          show();
        })
        .on("presence", { event: "sync" }, readPeers)
        .on("presence", { event: "join" }, readPeers)
        .on("presence", { event: "leave" }, readPeers)
        .subscribe((status) => {
          if (status === "SUBSCRIBED") void track();
        });
    };
    connectRef.current = connect;
    void load().then(() => {
      if (!active) return;
      void connect();
      timer = window.setInterval(() => { void pull().catch(() => undefined); }, 2000);
      timerRef.current = timer;
    }).catch((caught) => {
      if (active) setError(caught instanceof Error ? caught.message : "Could not load the document.");
    });
    return () => {
      active = false;
      window.clearInterval(timer);
      doc.off("update", publish);
      const channel = channelRef.current;
      channelRef.current = null;
      if (channel) void supabase.removeChannel(channel);
      doc.destroy();
      if (docRef.current === doc) docRef.current = null;
    };
  }, [pageId, canEdit, docKind, userId]);

  useEffect(() => {
    const channel = channelRef.current;
    if (!channel || !userId) return;
    void channel.track({ userId, name: viewerName, caret: caretRef.current });
  }, [viewerName, userId, peers.length]);

  const selected = versions.find((version) => version.id === selectedId) ?? null;
  const diff = selected ? diffText(text, selected.body) : { added: [], removed: [] };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2 text-xs">
        {peers.map((peer) => (
          <span key={`${peer.userId}-${peer.caret}`} data-testid="doc-caret" data-name={peer.name} className="rounded bg-cu-accent-soft px-2 py-1">
            {peer.name} caret {peer.caret}
          </span>
        ))}
      </div>
      <textarea
        data-testid="doc-collab"
        aria-label="Collaborative page text"
        value={text}
        disabled={!canEdit}
        onChange={(event) => {
          const next = event.target.value;
          setCollabText(next);
          const doc = docRef.current;
          if (!doc || !canEdit) return;
          doc.transact(() => applyLocalText(doc.getText("body"), next), "local");
        }}
        onSelect={(event) => {
          caretRef.current = event.currentTarget.selectionStart ?? 0;
          const channel = channelRef.current;
          if (channel && userId) void channel.track({ userId, name: nameRef.current, caret: caretRef.current });
        }}
        className="h-24 w-full rounded border border-cu-border p-2 text-sm"
      />
      {docKind === "meeting_notes" ? (
        <div data-testid="meeting-template" className="grid gap-1 text-sm">
          <h3 data-testid="meeting-attendees">Attendees</h3>
          <h3 data-testid="meeting-agenda">Agenda</h3>
          <h3 data-testid="meeting-action">Action items</h3>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-1 text-xs">
        <button type="button" data-testid="doc-collab-disconnect" onClick={() => {
          setConnected(false);
          window.clearInterval(timerRef.current);
          const channel = channelRef.current;
          channelRef.current = null;
          if (channel) void createClient().removeChannel(channel);
        }}>Disconnect</button>
        <button type="button" data-testid="doc-collab-reconnect" onClick={() => {
          setConnected(true);
          void pullRef.current();
          void connectRef.current();
          window.clearInterval(timerRef.current);
          timerRef.current = window.setInterval(() => { void pullRef.current().catch(() => undefined); }, 2000);
        }}>Reconnect</button>
        <button type="button" data-testid="doc-version-save" disabled={!canEdit} onClick={() => {
          void saveCollabSnapshot(pageId, textRef.current).then(() => {
            void queryClient.invalidateQueries({ queryKey: ["docVersions", pageId] });
            refreshVersions();
          }).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not save the snapshot."));
        }}>Save snapshot</button>
      </div>
      <p className="text-xs text-cu-text-secondary">{connected ? "Connected" : "Disconnected"}</p>
      <div className="space-y-1">
        {versions.map((version) => (
          <button key={version.id} type="button" data-testid="doc-version" data-body={version.body} className="block w-full rounded border border-cu-border px-2 py-1 text-left text-xs" onClick={() => setSelectedId(version.id)}>
            {version.createdAt.slice(11, 19)} {version.body.slice(0, 80)}
          </button>
        ))}
      </div>
      {selected ? (
        <div className="space-y-1 text-xs">
          <p data-testid="doc-version-diff">added: {diff.added.join(", ")} removed: {diff.removed.join(", ")}</p>
          <button type="button" data-testid="doc-version-restore" disabled={!canEdit} onClick={() => {
            const doc = docRef.current;
            if (!doc) return;
            doc.transact(() => applyLocalText(doc.getText("body"), selected.body), "local");
            setCollabText(selected.body);
            void saveCollabSnapshot(pageId, selected.body).then(refreshVersions).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not restore the snapshot."));
          }}>Restore</button>
        </div>
      ) : null}
      {error ? <p className="text-xs text-red-600" role="alert">{error}</p> : null}
    </div>
  );
}
