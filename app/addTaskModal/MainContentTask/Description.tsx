"use client";

import { useUpdateTaskForm } from "@/app/(dashboard)/_hooks/useUpdateTaskForm";
import { useTaskFormContext } from "@/context/FormProviders/TaskFormProvider";
import { useTaskById } from "@/hooks/useTaskById";
import { Icons } from "@/icons/icons";
import { useParams } from "next/navigation";
import React, { useEffect, useState } from "react";
import { updateTaskExtendedFields } from "@/lib/supabase/taskLifecycle";
import { useQueryClient } from "@tanstack/react-query";

const Description = () => {
  const params = useParams();
  const taskId = params.taskId as string;
  const queryClient = useQueryClient();

  const { data: task } = useTaskById(taskId);
  const { formData } = useTaskFormContext();
  const { updateTaskForm } = useUpdateTaskForm();
  const [descriptionFieldOpen, setDescriptionFieldOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (task) {
      setDraft(task.details ?? "");
    }
  }, [task]);

  const activeValue = draft !== "" || descriptionFieldOpen ? draft : formData.details || task?.details || "";

  const handleSave = async () => {
    if (!taskId) return;
    setSaving(true);
    try {
      updateTaskForm("details", draft);
      await updateTaskExtendedFields(taskId, { details: draft });
      await queryClient.invalidateQueries({ queryKey: ["task", taskId] });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-row items-center w-full">
      {!descriptionFieldOpen && !task?.details?.trim() ? (
        <button
          type="button"
          className="flex items-center h-8 w-full px-2 hover:bg-cu-hover rounded-md group"
          onClick={() => setDescriptionFieldOpen(true)}
        >
          <div className="flex justify-center items-center w-4 h-4 mr-2.5">
            <Icons.EmptyDocIcon className="text-[16px] text-cu-text-muted group-hover:text-cu-text" />
          </div>
          <div className="font-sans text-sm text-cu-text-muted group-hover:text-cu-text">
            Add description
          </div>
        </button>
      ) : (
        <div className="space-y-2 w-full">
          <textarea
            className="w-full resize-y bg-transparent text-sm text-cu-text placeholder:text-cu-text-muted focus:outline-none p-2"
            placeholder="Write a rich description, notes, or checklist context..."
            rows={5}
            maxLength={20000}
            value={activeValue}
            onChange={(e) => {
              const value = e.target.value;
              setDraft(value);
              updateTaskForm("details", value);
            }}
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="rounded-md bg-cu-accent px-3 py-1 text-xs font-semibold text-white hover:bg-cu-accent-hover disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save description"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Description;
