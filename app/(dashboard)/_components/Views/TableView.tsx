"use client";

import { Fragment, useState, type PointerEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { TaskStatus } from "@/app/(dashboard)/[id]/home/types";
import { Task } from "@/app/server-actions/types";
import { patchSavedView, persistTaskPlacement, taskDue } from "@/lib/supabase/views";
import { dateFromDayKey, dueDayKey, groupTasks } from "@/lib/views/viewState";
import { createClient } from "@/lib/supabase/client";
import { upsertFieldValue } from "@/lib/supabase/collaboration";
import { useData } from "@/context/DataProvider/DataProvider";
import { useViewControls } from "./ViewControls";

const PAGE_SIZE = 20;
const EDITABLE = ["text", "number", "date", "checkbox", "dropdown"];

type FieldRow = { id: string; name: string; field_type: string; config: { options?: string[] } };
type ValueRow = { field_id: string; task_id: string; value: unknown };

function columnSettings(config: Record<string, unknown> | undefined) {
  const columns = config?.columns;
  return columns && typeof columns === "object" ? (columns as Record<string, { visible?: boolean; width?: number }>) : {};
}

export default function TableView({ tasks }: { tasks: Task[] }) {
  const controls = useViewControls();
  const queryClient = useQueryClient();
  const { listId } = useData();
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const selected = controls?.savedViews.find((view) => view.id === controls.selectedId);
  const columns = columnSettings(selected?.config);
  const visible = (key: string) => columns[key]?.visible !== false;
  const widthOf = (key: string, fallback: number) => columns[key]?.width ?? fallback;
  const fields = useQuery({
    queryKey: ["tableFields", listId],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error: fieldError } = await supabase
        .from("custom_field_definitions")
        .select("id, name, field_type, config")
        .or(`list_id.eq.${listId},list_id.is.null`);
      if (fieldError) throw new Error(fieldError.message);
      return ((data ?? []) as FieldRow[]).filter((field) => EDITABLE.includes(field.field_type));
    },
    enabled: Boolean(listId),
  });
  const taskIds = tasks.map((task) => task.id).filter((id): id is string => Boolean(id));
  const values = useQuery({
    queryKey: ["tableFieldValues", taskIds.join(",")],
    queryFn: async () => {
      if (taskIds.length === 0) return [];
      const supabase = createClient();
      const { data, error: valueError } = await supabase.from("custom_field_values").select("field_id, task_id, value").in("task_id", taskIds);
      if (valueError) throw new Error(valueError.message);
      return (data ?? []) as ValueRow[];
    },
    enabled: taskIds.length > 0,
  });
  const subtasks = useQuery({
    queryKey: ["tableSubtasks", taskIds.join(",")],
    queryFn: async () => {
      if (taskIds.length === 0) return [];
      const supabase = createClient();
      const { data, error: subtaskError } = await supabase.from("subtasks").select("id, name, task_id, status").in("task_id", taskIds).is("deleted_at", null);
      if (subtaskError) throw new Error(subtaskError.message);
      return data ?? [];
    },
    enabled: taskIds.length > 0,
  });
  const pageCount = Math.max(1, Math.ceil(tasks.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const paged = tasks.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const groups = groupTasks(paged, controls?.groupBy ?? "status");
  const mode = String(selected?.config.subtaskMode ?? "collapsed");
  const start = tasks.length === 0 ? 0 : safePage * PAGE_SIZE + 1;
  const end = Math.min(tasks.length, (safePage + 1) * PAGE_SIZE);
  const shownFields = (fields.data ?? []).filter((field) => visible(`field:${field.id}`));

  const save = async (task: Task, patch: { taskName?: string; status?: TaskStatus; dueDate?: Date | null }) => {
    if (!task.id) return;
    setError("");
    try {
      await persistTaskPlacement(task.id, patch);
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the row.");
    }
  };

  const saveField = async (fieldId: string, taskId: string, value: unknown) => {
    setError("");
    try {
      await upsertFieldValue(fieldId, taskId, value);
      await queryClient.invalidateQueries({ queryKey: ["tableFieldValues"] });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the custom field.");
    }
  };

  return (
    <div data-testid="table-view" className="min-w-0 overflow-x-auto p-3">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead className="sticky top-0 z-20 bg-cu-surface text-left text-xs text-cu-text-secondary">
          <tr>
            <th className="sticky left-0 z-30 border-b border-cu-border bg-cu-surface px-2 py-1" style={{ width: widthOf("name", 220) }}>
              Task
              <span className="ml-1 cursor-col-resize" onPointerDown={(event) => resizeColumn(event, "name", widthOf("name", 220), selected?.id, selected?.config)}>↔</span>
            </th>
            {visible("status") ? <th className="border-b border-cu-border px-2 py-1" style={{ width: widthOf("status", 120) }}>Status<span className="ml-1 cursor-col-resize" data-testid="column-resize-status" onPointerDown={(event) => resizeColumn(event, "status", widthOf("status", 120), selected?.id, selected?.config)}>↔</span></th> : null}
            {visible("due") ? <th className="border-b border-cu-border px-2 py-1" style={{ width: widthOf("due", 140) }}>Due<span className="ml-1 cursor-col-resize" data-testid="column-resize-due" onPointerDown={(event) => resizeColumn(event, "due", widthOf("due", 140), selected?.id, selected?.config)}>↔</span></th> : null}
            {visible("priority") ? <th className="border-b border-cu-border px-2 py-1" style={{ width: widthOf("priority", 100) }}>Priority<span className="ml-1 cursor-col-resize" data-testid="column-resize-priority" onPointerDown={(event) => resizeColumn(event, "priority", widthOf("priority", 100), selected?.id, selected?.config)}>↔</span></th> : null}
            {shownFields.map((field) => (
              <th key={field.id} className="border-b border-cu-border px-2 py-1" style={{ width: widthOf(`field:${field.id}`, 140) }}>
                {field.name}
                <span className="ml-1 cursor-col-resize" data-testid={`column-resize-${field.id}`} onPointerDown={(event) => resizeColumn(event, `field:${field.id}`, widthOf(`field:${field.id}`, 140), selected?.id, selected?.config)}>↔</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <Fragment key={group.id}>
              <tr>
                <td colSpan={4 + shownFields.length} className="bg-cu-page px-2 py-1 text-xs font-semibold text-cu-text-secondary">{group.label}</td>
              </tr>
              {group.tasks.map((task) => {
                const children = (subtasks.data ?? []).filter((row) => String(row.task_id) === task.id);
                const separate = mode === "separate";
                return (
                  <Fragment key={task.id}>
                    <tr data-testid="table-row" data-task-name={task.taskName}>
                      <td className="sticky left-0 z-10 border-b border-cu-border bg-cu-page px-2 py-1" style={{ width: widthOf("name", 220) }}>
                        <input
                          aria-label={`Table name ${task.taskName}`}
                          defaultValue={task.taskName}
                          className="h-8 w-full rounded border border-transparent bg-transparent px-1 hover:border-cu-border"
                          onBlur={(event) => {
                            const next = event.target.value.trim();
                            if (next && next !== task.taskName) void save(task, { taskName: next });
                          }}
                        />
                        {mode === "collapsed" && children.length > 0 ? <p className="text-[10px] text-cu-text-muted">{children.length} subtasks</p> : null}
                      </td>
                      {visible("status") ? <td className="border-b border-cu-border px-2 py-1">{task.status}</td> : null}
                      {visible("due") ? (
                        <td className="border-b border-cu-border px-2 py-1">
                          <input
                            aria-label={`Table due ${task.taskName}`}
                            type="date"
                            defaultValue={dueDayKey(taskDue(task)) ?? ""}
                            className="h-8 rounded border border-cu-border bg-cu-page px-1 text-xs"
                            onChange={(event) => {
                              void save(task, { dueDate: event.target.value ? dateFromDayKey(event.target.value) : null });
                            }}
                          />
                        </td>
                      ) : null}
                      {visible("priority") ? <td className="border-b border-cu-border px-2 py-1 text-cu-text-secondary">{task.priority || "—"}</td> : null}
                      {shownFields.map((field) => {
                        const current = (values.data ?? []).find((row) => row.field_id === field.id && row.task_id === task.id);
                        return (
                          <td key={field.id} className="border-b border-cu-border px-2 py-1">
                            <FieldCell field={field} taskId={task.id || ""} value={current?.value} onSave={saveField} />
                          </td>
                        );
                      })}
                    </tr>
                    {mode === "expanded"
                      ? children.map((child) => (
                        <tr key={String(child.id)} data-testid="subtask-row">
                          <td className="sticky left-0 border-b border-cu-border bg-cu-page px-6 py-1 text-xs text-cu-text-secondary">{String(child.name)}</td>
                        </tr>
                      ))
                      : null}
                    {separate
                      ? children.map((child) => (
                        <tr key={String(child.id)} data-testid="subtask-row" data-task-name={String(child.name)}>
                          <td className="sticky left-0 border-b border-cu-border bg-cu-page px-2 py-1 text-xs">{String(child.name)}</td>
                          {visible("status") ? <td className="border-b border-cu-border px-2 py-1 text-xs">{String(child.status)}</td> : null}
                        </tr>
                      ))
                      : null}
                  </Fragment>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex gap-2 text-xs">
        <button type="button" data-testid="table-previous" onClick={() => setPage((value) => Math.max(0, value - 1))}>Previous</button>
        <span data-testid="table-range">{start}–{end} of {tasks.length}</span>
        <button type="button" data-testid="table-next" onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}>Next</button>
      </div>
      {error ? <p className="mt-2 text-xs text-red-600" role="alert">{error}</p> : null}
    </div>
  );
}

function FieldCell({
  field,
  taskId,
  value,
  onSave,
}: {
  field: FieldRow;
  taskId: string;
  value: unknown;
  onSave: (fieldId: string, taskId: string, value: unknown) => Promise<void>;
}) {
  const text = value == null ? "" : String(value);
  if (field.field_type === "checkbox") {
    return (
      <input
        data-testid="custom-field-cell"
        aria-label={field.name}
        type="checkbox"
        defaultChecked={value === true || value === "true"}
        onChange={(event) => void onSave(field.id, taskId, event.target.checked)}
      />
    );
  }
  if (field.field_type === "dropdown") {
    const options = Array.isArray(field.config?.options) ? field.config.options : [];
    return (
      <select data-testid="custom-field-cell" aria-label={field.name} defaultValue={text} className="h-8 rounded border border-cu-border bg-cu-page px-1 text-xs" onChange={(event) => void onSave(field.id, taskId, event.target.value)}>
        <option value="">—</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    );
  }
  return (
    <input
      data-testid="custom-field-cell"
      aria-label={field.name}
      type={field.field_type === "number" ? "number" : field.field_type === "date" ? "date" : "text"}
      defaultValue={field.field_type === "date" ? text.slice(0, 10) : text}
      className="h-8 w-full rounded border border-cu-border bg-cu-page px-1 text-xs"
      onBlur={(event) => {
        const next = field.field_type === "number" ? Number(event.target.value) : event.target.value;
        void onSave(field.id, taskId, next);
      }}
    />
  );
}

function resizeColumn(event: PointerEvent<HTMLSpanElement>, key: string, startWidth: number, viewId: string | undefined, config: Record<string, unknown> | undefined) {
  if (!viewId || !config) return;
  const startX = event.clientX;
  const move = (pointer: globalThis.PointerEvent) => {
    const width = Math.max(80, startWidth + pointer.clientX - startX);
    const columns = columnSettings(config);
    void patchSavedView(viewId, { config: { ...config, columns: { ...columns, [key]: { ...columns[key], width, visible: columns[key]?.visible !== false } } } });
  };
  window.addEventListener("pointerup", move, { once: true });
}
