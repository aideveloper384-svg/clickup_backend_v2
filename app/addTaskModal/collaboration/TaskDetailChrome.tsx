"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { findTaskLocation } from "@/lib/supabase/data";
import {
  createAttachmentSignedUrl,
  getTaskChrome,
  updateTaskChrome,
  uploadTaskAttachment,
} from "@/lib/supabase/collaboration";
import { updateTaskExtendedFields } from "@/lib/supabase/taskLifecycle";
import { TaskStatus } from "@/app/(dashboard)/[id]/home/types";
import { useTaskById } from "@/hooks/useTaskById";

const LAYOUTS = [
  { id: "default", label: "Default" },
  { id: "focus", label: "Focus" },
  { id: "sidebar", label: "Sidebar" },
] as const;

export function TaskStatusSwitcher() {
  const params = useParams();
  const taskId = String(params.taskId ?? "");
  const queryClient = useQueryClient();
  const { data: task } = useTaskById(taskId);
  const [pending, setPending] = useState(false);

  const onChange = async (value: string) => {
    if (!taskId) return;
    setPending(true);
    try {
      const status =
        value === TaskStatus.completed
          ? TaskStatus.completed
          : value === TaskStatus.inProgress
            ? TaskStatus.inProgress
            : TaskStatus.todo;
      await updateTaskExtendedFields(taskId, { status });
      await queryClient.invalidateQueries({ queryKey: ["task", taskId] });
      await queryClient.invalidateQueries({ queryKey: ["taskSummaries"] });
    } finally {
      setPending(false);
    }
  };

  return (
    <label className="flex items-center gap-1 text-xs text-gray-600 min-w-0">
      <span className="sr-only">Status</span>
      <select
        aria-label="Task status"
        data-testid="task-status-switcher"
        className="h-8 max-w-[140px] rounded-md border border-gray-200 bg-white px-2 text-xs text-gray-800"
        value={task?.status ?? TaskStatus.todo}
        disabled={!task || pending}
        onChange={(event) => void onChange(event.target.value)}
      >
        <option value={TaskStatus.todo}>To do</option>
        <option value={TaskStatus.inProgress}>In Progress</option>
        <option value={TaskStatus.completed}>Completed</option>
      </select>
    </label>
  );
}

export function TaskLayoutSwitcher() {
  const params = useParams();
  const taskId = String(params.taskId ?? "");
  const queryClient = useQueryClient();
  const { data: chrome } = useQuery({
    queryKey: ["taskChrome", taskId],
    queryFn: () => getTaskChrome(taskId),
    enabled: Boolean(taskId),
  });
  const current = chrome?.detailLayout ?? "default";

  return (
    <div className="flex items-center rounded-md border border-gray-200 overflow-hidden" role="group" aria-label="Task layout">
      {LAYOUTS.map((layout) => (
        <button
          key={layout.id}
          type="button"
          aria-pressed={current === layout.id}
          className={`px-2 h-8 text-xs ${
            current === layout.id ? "bg-indigo-600 text-white" : "bg-white text-gray-600 hover:bg-gray-100"
          }`}
          onClick={() => {
            void updateTaskChrome(taskId, { detailLayout: layout.id }).then(() =>
              queryClient.invalidateQueries({ queryKey: ["taskChrome", taskId] })
            );
          }}
        >
          {layout.label}
        </button>
      ))}
    </div>
  );
}

export function TaskCover() {
  const params = useParams();
  const taskId = String(params.taskId ?? "");
  const queryClient = useQueryClient();
  const { data: chrome } = useQuery({
    queryKey: ["taskChrome", taskId],
    queryFn: () => getTaskChrome(taskId),
    enabled: Boolean(taskId),
  });
  const { data: signedUrl } = useQuery({
    queryKey: ["coverUrl", chrome?.coverStoragePath],
    queryFn: () => createAttachmentSignedUrl(chrome?.coverStoragePath || ""),
    enabled: Boolean(chrome?.coverStoragePath),
  });
  const [message, setMessage] = useState("");

  const onFile = async (file: File | undefined) => {
    if (!file || !taskId) return;
    setMessage("");
    try {
      const location = await findTaskLocation(taskId);
      if (!location) throw new Error("You do not have access to this task.");
      const uploaded = await uploadTaskAttachment({
        workspaceId: location.workspaceId,
        taskId,
        file,
      });
      await updateTaskChrome(taskId, { coverStoragePath: uploaded.storagePath });
      await queryClient.invalidateQueries({ queryKey: ["taskChrome", taskId] });
      await queryClient.invalidateQueries({ queryKey: ["taskAttachments", taskId] });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not set the cover.");
    }
  };

  return (
    <div className="mb-4">
      {signedUrl ? (
        <img src={signedUrl} alt="Task cover" className="mb-2 h-36 w-full rounded-lg object-cover" />
      ) : null}
      <label className="inline-flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
        <span className="rounded-md border border-gray-200 px-2 py-1 hover:bg-gray-50">Add cover</span>
        <input
          data-testid="cover-input"
          className="sr-only"
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          onChange={(event) => void onFile(event.target.files?.[0])}
        />
      </label>
      {message ? <p className="mt-1 text-xs text-red-600">{message}</p> : null}
    </div>
  );
}
