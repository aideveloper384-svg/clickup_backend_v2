"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createReminder } from "@/lib/supabase/productivity";

export default function ReminderForm({ workspaceId, onCreated }: { workspaceId: string; onCreated?: () => void }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState("2026-12-20T09:00");
  const [recurrence, setRecurrence] = useState("none");
  const [assignee, setAssignee] = useState("");
  const [error, setError] = useState("");

  const save = async () => {
    setError("");
    try {
      if (!title.trim()) throw new Error("Name the reminder.");
      await createReminder({
        workspaceId,
        title,
        remindAt: new Date(when).toISOString(),
        recurrence,
        assigneeId: assignee.trim() || null,
      });
      await queryClient.invalidateQueries({ queryKey: ["reminders", workspaceId] });
      onCreated?.();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the reminder.");
    }
  };

  return (
    <div className="space-y-2 p-4">
      <input data-testid="reminder-title" aria-label="Reminder title" value={title} onChange={(event) => setTitle(event.target.value)} className="h-9 w-full rounded border border-cu-border px-2 text-sm" placeholder="Reminder" />
      <input data-testid="reminder-when" aria-label="Reminder time" type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} className="h-9 w-full rounded border border-cu-border px-2 text-sm" />
      <select aria-label="Recurrence" value={recurrence} onChange={(event) => setRecurrence(event.target.value)} className="h-9 w-full rounded border border-cu-border px-2 text-sm">
        <option value="none">Does not repeat</option>
        <option value="daily">Daily</option>
        <option value="weekly">Weekly</option>
      </select>
      <input aria-label="Delegate to user id" value={assignee} onChange={(event) => setAssignee(event.target.value)} className="h-9 w-full rounded border border-cu-border px-2 text-sm" placeholder="Assignee user id, optional" />
      <button type="button" data-testid="reminder-save" className="h-9 rounded bg-cu-accent px-3 text-sm font-semibold text-white" onClick={() => void save()}>Save reminder</button>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
      <p className="text-xs text-cu-text-muted">Only the creator or the assignee can edit a delegated reminder.</p>
    </div>
  );
}
