import { createClient } from "@/lib/supabase/client";
import { requireCurrentUserId } from "@/lib/supabase/auth";

export type InboxKind = "assignment" | "mention" | "due_date" | "reply" | "status";

export type InboxItem = {
  id: string;
  workspaceId: string;
  kind: InboxKind;
  title: string;
  taskId: string | null;
  commentId: string | null;
  readAt: string | null;
  snoozedUntil: string | null;
  clearedAt: string | null;
  createdAt: string;
};

type AnyRow = Record<string, unknown>;

function assertOk(error: { message?: string } | null, fallback: string) {
  if (error) throw new Error(error.message || fallback);
}

export async function listInbox(workspaceId: string): Promise<InboxItem[]> {
  if (!workspaceId) return [];
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("inbox_items")
    .select("id, workspace_id, kind, title, task_id, comment_id, read_at, snoozed_until, cleared_at, created_at")
    .eq("workspace_id", workspaceId)
    .eq("recipient_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  assertOk(error, "Could not load inbox.");
  return (data ?? []).map((row) => {
    const item = row as AnyRow;
    return {
      id: String(item.id),
      workspaceId: String(item.workspace_id),
      kind: String(item.kind) as InboxKind,
      title: String(item.title),
      taskId: item.task_id ? String(item.task_id) : null,
      commentId: item.comment_id ? String(item.comment_id) : null,
      readAt: item.read_at ? String(item.read_at) : null,
      snoozedUntil: item.snoozed_until ? String(item.snoozed_until) : null,
      clearedAt: item.cleared_at ? String(item.cleared_at) : null,
      createdAt: String(item.created_at),
    };
  });
}

export async function setInboxRead(itemId: string, read: boolean) {
  const supabase = createClient();
  const { error } = await supabase
    .from("inbox_items")
    .update({ read_at: read ? new Date().toISOString() : null })
    .eq("id", itemId);
  assertOk(error, "Could not update the inbox item.");
}
