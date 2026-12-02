"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Icons } from "@/icons/icons";
import WidgetHeader from "../../_components/SubNavBar/WidgetHeader";
import { ShellBreadcrumbs, WorkspaceBadgeIcon } from "../../_components/ShellStates/ShellBreadcrumbs";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { useGetWorkspaceById } from "@/hooks/useGetWorkspaceById";
import { InboxItem, listInbox, setInboxRead } from "@/lib/supabase/inbox";
import { createClient } from "@/lib/supabase/client";
import { useCurrentAuthUser } from "@/hooks/useCurrentAuthUser";
import { loadFocusMode, muteInboxTask, saveFocusMode } from "@/lib/supabase/productivity";

type Tab = "important" | "other" | "snoozed" | "cleared";

const IMPORTANT = new Set(["assignment", "mention"]);

export default function InboxPage() {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId = (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const { data: workspace } = useGetWorkspaceById(workspaceId);
  const queryClient = useQueryClient();
  const { userId } = useCurrentAuthUser();
  const [tab, setTab] = useState<Tab>("important");
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!workspaceId) return;
    void loadFocusMode(workspaceId).then(setFocus);
  }, [workspaceId]);
  const inbox = useQuery({
    queryKey: ["inbox", workspaceId],
    queryFn: () => listInbox(workspaceId),
    enabled: Boolean(workspaceId),
  });

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      if (data.session?.access_token) await supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel(`inbox-${userId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "inbox_items", filter: `recipient_id=eq.${userId}` },
          () => {
            void queryClient.invalidateQueries({ queryKey: ["inbox", workspaceId] });
          }
        )
        .subscribe();
    })();
    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [queryClient, userId, workspaceId]);

  const items = inbox.data ?? [];
  const unread = items.filter((item) => !item.readAt && !item.clearedAt).length;
  const visible = items.filter((item) => {
    if (tab === "cleared") return Boolean(item.clearedAt);
    if (item.clearedAt) return false;
    if (tab === "snoozed") return Boolean(item.snoozedUntil && item.snoozedUntil > new Date().toISOString());
    if (item.snoozedUntil && item.snoozedUntil > new Date().toISOString()) return false;
    if (focus) return IMPORTANT.has(item.kind);
    if (tab === "important") return IMPORTANT.has(item.kind);
    return !IMPORTANT.has(item.kind);
  });

  const patch = async (item: InboxItem, change: { read?: boolean; snoozedUntil?: string | null; clearedAt?: string | null }) => {
    const supabase = createClient();
    const db: Record<string, string | null> = {};
    if (change.read !== undefined) db.read_at = change.read ? new Date().toISOString() : null;
    if (change.snoozedUntil !== undefined) db.snoozed_until = change.snoozedUntil;
    if (change.clearedAt !== undefined) db.cleared_at = change.clearedAt;
    await supabase.from("inbox_items").update(db).eq("id", item.id);
    await queryClient.invalidateQueries({ queryKey: ["inbox", workspaceId] });
  };

  const markAll = async () => {
    await Promise.all(visible.filter((item) => !item.readAt).map((item) => setInboxRead(item.id, true)));
    await queryClient.invalidateQueries({ queryKey: ["inbox", workspaceId] });
  };

  return (
    <div className="flex flex-1 flex-col min-w-0 bg-cu-page">
      <WidgetHeader>
        <ShellBreadcrumbs
          items={[
            {
              label: workspace?.name || "Workspace",
              href: workspaceId ? `/${workspaceId}/home` : "/",
              icon: <WorkspaceBadgeIcon name={workspace?.name} />,
            },
            { label: "Inbox", icon: <Icons.InboxIcon className="text-[14px]" /> },
          ]}
        />
      </WidgetHeader>
      <div className="mx-auto w-full max-w-3xl min-w-0 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold text-cu-text">Inbox</h1>
          <span data-testid="inbox-unread" className="rounded-full bg-cu-accent-soft px-2 py-0.5 text-xs font-semibold text-cu-accent-text">
            {unread} unread
          </span>
        </div>
        <div className="mb-3 flex flex-wrap gap-1">
          {(["important", "other", "snoozed", "cleared"] as Tab[]).map((name) => (
            <button key={name} type="button" data-testid={`inbox-tab-${name}`} className={`rounded-md px-2 py-1 text-xs capitalize ${tab === name ? "bg-cu-accent text-white" : "border border-cu-border"}`} onClick={() => setTab(name)}>
              {name}
            </button>
          ))}
          <button type="button" className="rounded-md border border-cu-border px-2 py-1 text-xs" onClick={() => void markAll()}>Mark all read</button>
          <button type="button" data-testid="inbox-focus" className="rounded-md border border-cu-border px-2 py-1 text-xs" onClick={() => {
            const next = !focus;
            setFocus(next);
            if (workspaceId) void saveFocusMode(workspaceId, next);
          }}>
            {focus ? "Exit focus" : "Focus mode"}
          </button>
        </div>
        <ul className="flex flex-col gap-2">
          {visible.length === 0 ? (
            <li className="rounded-lg border border-cu-border bg-cu-surface p-4 text-sm text-cu-text-muted">
              No notifications in this tab.
            </li>
          ) : (
            visible.map((item) => (
              <li key={item.id} data-testid="inbox-item" data-read={item.readAt ? "true" : "false"} className={`rounded-lg border border-cu-border p-3 ${item.readAt ? "bg-cu-page" : "bg-cu-surface"}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase text-cu-text-muted">{item.kind.replace("_", " ")}</p>
                    {item.taskId ? (
                      <Link href={item.commentId ? `/t/${item.taskId}#comment-${item.commentId}` : `/t/${item.taskId}`} className="text-sm font-medium text-cu-text hover:underline">
                        {item.title}
                      </Link>
                    ) : (
                      <p className="text-sm font-medium text-cu-text">{item.title}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <button type="button" data-testid={item.readAt ? "inbox-mark-unread" : "inbox-mark-read"} className="rounded border border-cu-border px-2 py-1 text-xs" onClick={() => void patch(item, { read: !item.readAt })}>
                      {item.readAt ? "Mark unread" : "Mark read"}
                    </button>
                    <button type="button" className="rounded border border-cu-border px-2 py-1 text-xs" onClick={() => void patch(item, { snoozedUntil: new Date(Date.now() + 86400000).toISOString() })}>Snooze</button>
                    {item.taskId ? <button type="button" data-testid="inbox-mute" className="rounded border border-cu-border px-2 py-1 text-xs" onClick={() => void muteInboxTask(workspaceId, item.taskId || "")}>Mute</button> : null}
                    <button type="button" className="rounded border border-cu-border px-2 py-1 text-xs" onClick={() => void patch(item, { clearedAt: item.clearedAt ? null : new Date().toISOString() })}>
                      {item.clearedAt ? "Restore" : "Clear"}
                    </button>
                  </div>
                </div>
              </li>
            ))
          )}
        </ul>
        <p data-testid="inbox-nyi" className="mt-4 text-xs text-cu-text-muted">
          Not Yet Implemented: email and browser push.
        </p>
      </div>
    </div>
  );
}
