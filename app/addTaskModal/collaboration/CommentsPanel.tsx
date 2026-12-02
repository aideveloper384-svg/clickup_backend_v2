"use client";

import { useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { findTaskLocation, listWorkspaceProfiles } from "@/lib/supabase/data";
import { useCurrentAuthUser } from "@/hooks/useCurrentAuthUser";
import { canScheduleComments, mentionToken } from "@/lib/collaboration/mentions";
import { renderCommentHtml } from "@/lib/collaboration/sanitize";
import {
  convertCommentToTask,
  createComment,
  getWorkspacePlan,
  listActivity,
  listComments,
  listReactions,
  toggleReaction,
  updateComment,
  type CommentRecord,
} from "@/lib/supabase/collaboration";

const REACTIONS = ["👍", "❤️", "✅", "👀"];

function stamp(iso: string) {
  return iso.replace("T", " ").slice(0, 16);
}

function wrapSelection(
  value: string,
  start: number,
  end: number,
  tag: string
) {
  const selected = value.slice(start, end) || "text";
  const next = `${value.slice(0, start)}<${tag}>${selected}</${tag}>${value.slice(end)}`;
  return next;
}

export default function CommentsPanel() {
  const params = useParams();
  const router = useRouter();
  const taskId = String(params.taskId ?? "");
  const queryClient = useQueryClient();
  const { userId } = useCurrentAuthUser();
  const [draft, setDraft] = useState("");
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [parentId, setParentId] = useState<string | null>(null);
  const [assigneeId, setAssigneeId] = useState("");
  const [scheduleAt, setScheduleAt] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [message, setMessage] = useState("");
  const [docNotice, setDocNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const locationQuery = useQuery({
    queryKey: ["taskLocation", taskId],
    queryFn: () => findTaskLocation(taskId),
    enabled: Boolean(taskId),
  });
  const workspaceId = locationQuery.data?.workspaceId ?? "";
  const listId = locationQuery.data?.listId ?? "";

  const { data: plan = "free" } = useQuery({
    queryKey: ["workspacePlan", workspaceId],
    queryFn: () => getWorkspacePlan(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const { data: members = [] } = useQuery({
    queryKey: ["workspaceProfiles", workspaceId],
    queryFn: () => listWorkspaceProfiles(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const { data: comments = [] } = useQuery({
    queryKey: ["taskComments", taskId],
    queryFn: () => listComments(taskId),
    enabled: Boolean(taskId),
  });
  const commentIds = comments.map((comment) => comment.id);
  const { data: reactions = [] } = useQuery({
    queryKey: ["taskReactions", taskId, commentIds.join(",")],
    queryFn: () => listReactions(commentIds),
    enabled: commentIds.length > 0,
  });
  const { data: activity = [] } = useQuery({
    queryKey: ["taskActivity", taskId],
    queryFn: () => listActivity(taskId),
    enabled: Boolean(taskId),
  });
  const { data: live = "connecting" } = useQuery({
    queryKey: ["taskLive", taskId],
    queryFn: async () => "connecting",
    enabled: false,
    initialData: "connecting",
  });

  const names = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of members) map.set(member.id, member.signUpFullName || member.signUpEmail);
    return map;
  }, [members]);
  const schedulingEnabled = canScheduleComments(plan);
  const roots = comments.filter((comment) => !comment.parentCommentId);
  const repliesOf = (id: string) => comments.filter((comment) => comment.parentCommentId === id);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["taskComments", taskId] });
    await queryClient.invalidateQueries({ queryKey: ["taskActivity", taskId] });
    await queryClient.invalidateQueries({ queryKey: ["taskReactions", taskId] });
  };

  const send = async () => {
    if (!workspaceId) return;
    setBusy(true);
    setMessage("");
    try {
      await createComment({
        workspaceId,
        taskId,
        parentCommentId: parentId,
        bodyHtml: draft,
        assigneeId: assigneeId || null,
        scheduledSendAt: scheduleAt ? new Date(scheduleAt).toISOString() : null,
      });
      setDraft("");
      setParentId(null);
      setScheduleAt("");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not post the comment.");
    } finally {
      setBusy(false);
    }
  };

  const insertMention = (kind: "user" | "task" | "doc") => {
    if (kind === "user") {
      const member = members.find((item) => item.id !== userId) ?? members[0];
      if (!member) return;
      setDraft((value) => `${value} ${mentionToken({ kind: "user", id: member.id, label: member.signUpFullName || "Teammate" })}`.trim());
      return;
    }
    if (kind === "task") {
      setDraft((value) => `${value} ${mentionToken({ kind: "task", id: taskId, label: "This task" })}`.trim());
      return;
    }
    const id = crypto.randomUUID();
    setDraft((value) => `${value} ${mentionToken({ kind: "doc", id, label: "Doc" })}`.trim());
  };

  const renderComment = (comment: CommentRecord, nested = false) => {
    const mine = comment.authorId === userId;
    const assigned = Boolean(comment.assigneeId);
    return (
      <article
        key={comment.id}
        data-testid="comment-body"
        className={`rounded-lg border border-gray-200 bg-white p-2 ${nested ? "ml-4 mt-2" : "mt-2"}`}
        onClick={(event) => {
          const target = event.target as HTMLElement;
          if (target.dataset.mention === "doc" && target.dataset.id && workspaceId) {
            router.push(`/${workspaceId}/docs?doc=${target.dataset.id}`);
          }
        }}
      >
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
          <span className="font-medium text-gray-800">{names.get(comment.authorId) || "Teammate"}</span>
          <time dateTime={comment.createdAt}>{stamp(comment.createdAt)}</time>
          {comment.scheduledSendAt && !comment.sentAt ? (
            <span data-testid="comment-scheduled">Scheduled for {stamp(comment.scheduledSendAt)}</span>
          ) : null}
          {assigned ? (
            <span>
              Assigned to {names.get(comment.assigneeId || "") || "teammate"}
              {comment.resolvedAt ? " · Resolved" : " · Open"}
            </span>
          ) : null}
        </div>
        {editingId === comment.id ? (
          <textarea
            aria-label="Edit comment"
            className="mt-2 w-full rounded-md border border-gray-200 p-2 text-sm"
            value={editDraft}
            onChange={(event) => setEditDraft(event.target.value)}
          />
        ) : (
          <div
            className="mt-1 text-sm text-gray-800 break-words [&_.mention-chip]:text-indigo-700"
            dangerouslySetInnerHTML={{ __html: renderCommentHtml(comment.bodyHtml) }}
          />
        )}
        <div className="mt-2 flex flex-wrap gap-1">
          {REACTIONS.map((emoji) => {
            const existing = reactions.find(
              (reaction) =>
                reaction.commentId === comment.id &&
                reaction.emoji === emoji &&
                reaction.userId === userId
            );
            const count = reactions.filter(
              (reaction) => reaction.commentId === comment.id && reaction.emoji === emoji
            ).length;
            return (
              <button
                key={emoji}
                type="button"
                className={`rounded-full border px-2 py-0.5 text-xs ${existing ? "border-indigo-400 bg-indigo-50" : "border-gray-200"}`}
                onClick={() => {
                  if (!userId) return;
                  void toggleReaction(comment.id, emoji, userId, existing?.id).then(refresh);
                }}
              >
                {emoji} {count || ""}
              </button>
            );
          })}
          <button type="button" className="text-xs text-gray-600 px-1" onClick={() => setParentId(comment.id)}>
            Reply
          </button>
          {mine ? (
            <>
              <button
                type="button"
                className="text-xs text-gray-600 px-1"
                onClick={() => {
                  setEditingId(comment.id);
                  setEditDraft(comment.bodyHtml);
                }}
              >
                Edit
              </button>
              <button
                type="button"
                className="text-xs text-red-600 px-1"
                onClick={() => void updateComment(comment.id, { deletedAt: new Date().toISOString() }).then(refresh)}
              >
                Delete
              </button>
            </>
          ) : null}
          {assigned && userId ? (
            <button
              type="button"
              className="text-xs text-gray-700 px-1"
              onClick={() =>
                void updateComment(comment.id, {
                  resolvedAt: comment.resolvedAt ? null : new Date().toISOString(),
                  resolvedBy: comment.resolvedAt ? null : userId,
                }).then(refresh)
              }
            >
              {comment.resolvedAt ? "Reopen" : "Resolve"}
            </button>
          ) : null}
          <button
            type="button"
            className="text-xs text-gray-700 px-1"
            onClick={() => {
              if (!listId || !workspaceId) return;
              void convertCommentToTask({ comment, listId, workspaceId })
                .then((created) => setMessage(`Created task ${created.taskName}`))
                .then(refresh)
                .catch((error: unknown) =>
                  setMessage(error instanceof Error ? error.message : "Could not convert the comment.")
                );
            }}
          >
            Convert to task
          </button>
        </div>
        {editingId === comment.id ? (
          <button
            type="button"
            className="mt-1 text-xs font-medium text-indigo-700"
            onClick={() =>
              void updateComment(comment.id, { bodyHtml: editDraft })
                .then(() => setEditingId(null))
                .then(refresh)
            }
          >
            Save edit
          </button>
        ) : null}
        {repliesOf(comment.id).map((reply) => renderComment(reply, true))}
      </article>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-gray-200 px-3 py-2">
        <h2 className="text-sm font-semibold text-gray-900">Activity & Comments</h2>
        <span data-testid="realtime-status" className="text-[11px] uppercase tracking-wide text-emerald-700">
          {live === "live" ? "Live" : "Connecting"}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {roots.map((comment) => renderComment(comment))}
        {roots.length === 0 ? <p className="text-xs text-gray-500">No comments yet.</p> : null}
        <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">Activity</h3>
        <ol className="mt-1 space-y-1" data-testid="task-activity">
          {activity.map((item) => (
            <li key={item.id} className="text-[11px] text-gray-600 break-words">
              <time dateTime={item.createdAt}>{stamp(item.createdAt)}</time> {item.action}
            </li>
          ))}
        </ol>
      </div>
      <div className="border-t border-gray-200 p-2">
        {parentId ? (
          <div className="mb-1 flex items-center justify-between text-[11px] text-gray-500">
            <span>Replying in thread</span>
            <button type="button" onClick={() => setParentId(null)}>Cancel</button>
          </div>
        ) : null}
        <div className="mb-1 flex flex-wrap gap-1">
          <button type="button" className="rounded border border-gray-200 px-1.5 text-xs" onClick={() => setDraft((value) => wrapSelection(value, selection.start, selection.end, "b"))}>Bold</button>
          <button type="button" className="rounded border border-gray-200 px-1.5 text-xs" onClick={() => setDraft((value) => wrapSelection(value, selection.start, selection.end, "i"))}>Italic</button>
          <button type="button" className="rounded border border-gray-200 px-1.5 text-xs" onClick={() => setDraft((value) => wrapSelection(value, selection.start, selection.end, "code"))}>Code</button>
          <button type="button" className="rounded border border-gray-200 px-1.5 text-xs" onClick={() => insertMention("user")}>Mention</button>
          <button type="button" className="rounded border border-gray-200 px-1.5 text-xs" onClick={() => insertMention("task")}>Task</button>
          <button type="button" className="rounded border border-gray-200 px-1.5 text-xs" onClick={() => insertMention("doc")}>Doc</button>
        </div>
        <textarea
          aria-label="Write a comment"
          data-testid="comment-composer"
          className="h-16 w-full resize-none rounded-md border border-gray-200 p-2 text-sm"
          placeholder="Write a comment..."
          value={draft}
          onSelect={(event) => {
            const target = event.currentTarget;
            setSelection({ start: target.selectionStart ?? 0, end: target.selectionEnd ?? 0 });
          }}
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <select
            aria-label="Assign comment"
            className="h-8 max-w-[140px] rounded-md border border-gray-200 bg-white text-xs"
            value={assigneeId}
            onChange={(event) => setAssigneeId(event.target.value)}
          >
            <option value="">Unassigned</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.signUpFullName || member.signUpEmail}
              </option>
            ))}
          </select>
          <input
            aria-label="Schedule comment"
            data-testid="comment-schedule"
            type="datetime-local"
            className="h-8 min-w-0 flex-1 rounded-md border border-gray-200 px-1 text-xs disabled:bg-gray-100"
            disabled={!schedulingEnabled}
            title={schedulingEnabled ? "Schedule this comment" : "Scheduled comments require an Unlimited plan or higher"}
            value={scheduleAt}
            onChange={(event) => setScheduleAt(event.target.value)}
          />
          <button
            type="button"
            data-testid="comment-send"
            className="h-8 rounded-md bg-indigo-600 px-3 text-xs font-semibold text-white disabled:opacity-50"
            disabled={busy || !draft.trim()}
            onClick={() => void send()}
          >
            {scheduleAt ? "Schedule" : "Send"}
          </button>
        </div>
        {!schedulingEnabled ? (
          <p className="mt-1 text-[11px] text-gray-500">Scheduled comments require an Unlimited plan or higher.</p>
        ) : null}
        {message ? <p className="mt-1 text-xs text-gray-700" role="status">{message}</p> : null}
        {docNotice ? <p className="mt-1 text-xs text-gray-700" role="status">{docNotice}</p> : null}
      </div>
    </div>
  );
}
