"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { findTaskLocation, listWorkspaceProfiles } from "@/lib/supabase/data";
import { columnCalculation, evaluateRollup } from "@/lib/collaboration/calculations";
import {
  detectFormulaCycles,
  evaluateFormula,
  FormulaError,
} from "@/lib/collaboration/formula";
import {
  CUSTOM_FIELD_TYPES,
  FIELD_TYPE_LABELS,
  numericFieldValue,
  type CustomFieldType,
} from "@/lib/collaboration/fields";
import { useCurrentAuthUser } from "@/hooks/useCurrentAuthUser";
import { getNestedSubtasks } from "@/lib/supabase/taskLifecycle";
import {
  createCustomField,
  deleteCustomField,
  listAttachments,
  listCustomFields,
  listFieldOptions,
  listFieldValues,
  listTaskSummaries,
  listValuesForFields,
  moveCustomField,
  updateCustomField,
  upsertFieldValue,
  type CustomFieldRecord,
} from "@/lib/supabase/collaboration";

const CALC_TYPES = new Set<CustomFieldType>(["number", "money", "rating", "progress_manual"]);

function FieldEditor({
  field,
  value,
  options,
  members,
  tasks,
  attachments,
  onSave,
}: {
  field: CustomFieldRecord;
  value: unknown;
  options: { id: string; label: string }[];
  members: { id: string; signUpFullName: string; signUpEmail: string }[];
  tasks: { id: string; taskName: string }[];
  attachments: { id: string; fileName: string }[];
  onSave: (value: unknown) => void;
}) {
  const text = typeof value === "string" ? value : value == null ? "" : String(value);
  if (field.fieldType === "long_text") {
    return (
      <textarea
        aria-label={field.name}
        data-testid={`custom-field-value-${field.name}`}
        className="min-h-16 w-full rounded-md border border-gray-200 p-2 text-sm"
        defaultValue={text}
        onBlur={(event) => onSave(event.target.value)}
      />
    );
  }
  if (field.fieldType === "checkbox") {
    return (
      <input
        aria-label={field.name}
        type="checkbox"
        checked={value === true}
        onChange={(event) => onSave(event.target.checked)}
      />
    );
  }
  if (field.fieldType === "rating") {
    const current = Number(value ?? 0);
    return (
      <div className="flex gap-1" aria-label={field.name}>
        {[1, 2, 3, 4, 5].map((score) => (
          <button
            key={score}
            type="button"
            className={`h-7 w-7 rounded border text-xs ${current >= score ? "bg-amber-100 border-amber-300" : "border-gray-200"}`}
            onClick={() => onSave(score)}
          >
            {score}
          </button>
        ))}
      </div>
    );
  }
  if (field.fieldType === "dropdown") {
    return (
      <select
        aria-label={field.name}
        className="h-9 w-full rounded-md border border-gray-200 bg-white px-2 text-sm"
        value={text}
        onChange={(event) => onSave(event.target.value)}
      >
        <option value="">Empty</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>{option.label}</option>
        ))}
      </select>
    );
  }
  if (field.fieldType === "labels" || field.fieldType === "people" || field.fieldType === "files" || field.fieldType === "relationship" || field.fieldType === "tasks") {
    const selected = Array.isArray(value) ? value.map(String) : [];
    const choices =
      field.fieldType === "people"
        ? members.map((member) => ({ id: member.id, label: member.signUpFullName || member.signUpEmail }))
        : field.fieldType === "files"
          ? attachments.map((file) => ({ id: file.id, label: file.fileName }))
          : field.fieldType === "labels"
            ? options
            : tasks.map((task) => ({ id: task.id, label: task.taskName }));
    return (
      <div className="flex flex-wrap gap-1" aria-label={field.name}>
        {choices.map((choice) => {
          const active = selected.includes(choice.id);
          return (
            <button
              key={choice.id}
              type="button"
              className={`rounded-full border px-2 py-1 text-xs ${active ? "border-indigo-400 bg-indigo-50" : "border-gray-200"}`}
              onClick={() =>
                onSave(active ? selected.filter((id) => id !== choice.id) : [...selected, choice.id])
              }
            >
              {choice.label}
            </button>
          );
        })}
      </div>
    );
  }
  if (field.fieldType === "money") {
    const amount = value && typeof value === "object" && "amount" in value ? String((value as { amount: unknown }).amount ?? "") : "";
    const currency = value && typeof value === "object" && "currency" in value ? String((value as { currency: unknown }).currency ?? "USD") : "USD";
    return (
      <div className="flex gap-1">
        <input
          aria-label={`${field.name} amount`}
          type="number"
          className="h-9 w-full rounded-md border border-gray-200 px-2 text-sm"
          defaultValue={amount}
          onBlur={(event) => onSave({ amount: Number(event.target.value), currency })}
        />
        <select
          aria-label={`${field.name} currency`}
          className="h-9 rounded-md border border-gray-200 bg-white px-1 text-sm"
          value={currency}
          onChange={(event) => onSave({ amount: Number(amount || 0), currency: event.target.value })}
        >
          <option>USD</option>
          <option>EUR</option>
          <option>GBP</option>
        </select>
      </div>
    );
  }
  if (field.fieldType === "location") {
    const loc = (value && typeof value === "object" ? value : {}) as { label?: string; lat?: number; lng?: number };
    return (
      <div className="grid grid-cols-1 gap-1 sm:grid-cols-3">
        <input aria-label={`${field.name} label`} className="h-9 rounded-md border border-gray-200 px-2 text-sm" defaultValue={loc.label ?? ""} placeholder="Place" onBlur={(event) => onSave({ ...loc, label: event.target.value })} />
        <input aria-label={`${field.name} latitude`} type="number" className="h-9 rounded-md border border-gray-200 px-2 text-sm" defaultValue={loc.lat ?? ""} placeholder="Lat" onBlur={(event) => onSave({ ...loc, lat: Number(event.target.value) })} />
        <input aria-label={`${field.name} longitude`} type="number" className="h-9 rounded-md border border-gray-200 px-2 text-sm" defaultValue={loc.lng ?? ""} placeholder="Lng" onBlur={(event) => onSave({ ...loc, lng: Number(event.target.value) })} />
      </div>
    );
  }
  if (field.fieldType === "signature") {
    const signed = value && typeof value === "object" ? (value as { name?: string; signedAt?: string }) : {};
    return (
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label={`${field.name} name`} className="h-9 rounded-md border border-gray-200 px-2 text-sm" defaultValue={signed.name ?? ""} placeholder="Type your name" onBlur={(event) => onSave({ name: event.target.value, signedAt: signed.signedAt })} />
        <button type="button" className="h-9 rounded-md border border-gray-200 px-2 text-xs" onClick={() => onSave({ name: signed.name || "Signed", signedAt: new Date().toISOString() })}>
          Sign
        </button>
        {signed.signedAt ? <span className="text-xs text-gray-500">Signed {signed.signedAt.slice(0, 16).replace("T", " ")}</span> : null}
      </div>
    );
  }
  if (field.fieldType === "voting") {
    return <p className="text-xs text-gray-500">Use the vote button on the field row.</p>;
  }
  if (field.fieldType === "date") {
    const date = text ? text.slice(0, 10) : "";
    return (
      <input aria-label={field.name} type="date" className="h-9 rounded-md border border-gray-200 px-2 text-sm" defaultValue={date} onBlur={(event) => onSave(event.target.value ? new Date(event.target.value).toISOString() : null)} />
    );
  }
  const inputType = field.fieldType === "email" ? "email" : field.fieldType === "phone" ? "tel" : field.fieldType === "website" ? "url" : field.fieldType === "number" || field.fieldType === "progress_manual" ? "number" : "text";
  return (
    <input
      aria-label={field.name}
      data-testid={`custom-field-value-${field.name}`}
      type={inputType}
      className="h-9 w-full rounded-md border border-gray-200 px-2 text-sm"
      defaultValue={text}
      onBlur={(event) => {
        const next = event.target.value;
        if (field.fieldType === "email" && next && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) return;
        if (field.fieldType === "website" && next && !/^https?:\/\//i.test(next)) return;
        if (field.fieldType === "number" || field.fieldType === "progress_manual") {
          onSave(next === "" ? null : Number(next));
          return;
        }
        onSave(next);
      }}
    />
  );
}

export default function CustomFieldsSection() {
  const params = useParams();
  const taskId = String(params.taskId ?? "");
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [fieldType, setFieldType] = useState<CustomFieldType>("text");
  const [scope, setScope] = useState<"workspace" | "space" | "list">("list");
  const [taskType, setTaskType] = useState("");
  const [optionsText, setOptionsText] = useState("");
  const [expression, setExpression] = useState("");
  const [rollupAgg, setRollupAgg] = useState<"sum" | "avg" | "min" | "max" | "count">("sum");
  const [rollupSource, setRollupSource] = useState("");
  const [pinned, setPinned] = useState(false);
  const [required, setRequired] = useState(false);
  const [hideGuests, setHideGuests] = useState(false);
  const [error, setError] = useState("");
  const { userId } = useCurrentAuthUser();

  const locationQuery = useQuery({
    queryKey: ["taskLocation", taskId],
    queryFn: () => findTaskLocation(taskId),
    enabled: Boolean(taskId),
  });
  const workspaceId = locationQuery.data?.workspaceId ?? "";
  const listId = locationQuery.data?.listId ?? "";
  const spaceId = locationQuery.data?.spaceId ?? "";

  const { data: fields = [] } = useQuery({
    queryKey: ["taskFields", workspaceId, listId, spaceId],
    queryFn: () => listCustomFields({ workspaceId, listId, spaceId }),
    enabled: Boolean(workspaceId),
  });
  const { data: values = [] } = useQuery({
    queryKey: ["taskFieldValues", taskId],
    queryFn: () => listFieldValues(taskId),
    enabled: Boolean(taskId),
  });
  const fieldIds = fields.map((field) => field.id);
  const { data: options = [] } = useQuery({
    queryKey: ["taskFieldOptions", fieldIds.join(",")],
    queryFn: () => listFieldOptions(fieldIds),
    enabled: fieldIds.length > 0,
  });
  const { data: columnValues = [] } = useQuery({
    queryKey: ["taskFieldColumns", fieldIds.join(",")],
    queryFn: () => listValuesForFields(fieldIds),
    enabled: fieldIds.length > 0,
  });
  const { data: members = [] } = useQuery({
    queryKey: ["workspaceProfiles", workspaceId],
    queryFn: () => listWorkspaceProfiles(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const { data: tasks = [] } = useQuery({
    queryKey: ["taskSummaries", listId],
    queryFn: () => listTaskSummaries(listId),
    enabled: Boolean(listId),
  });
  const { data: attachments = [] } = useQuery({
    queryKey: ["taskAttachments", taskId],
    queryFn: () => listAttachments(taskId),
    enabled: Boolean(taskId),
  });
  const { data: subtasks = [] } = useQuery({
    queryKey: ["nestedSubtasks", taskId],
    queryFn: () => getNestedSubtasks(taskId),
    enabled: Boolean(taskId),
  });

  const valueByField = useMemo(() => {
    const map = new Map<string, unknown>();
    for (const row of values) map.set(row.fieldId, row.value);
    return map;
  }, [values]);

  const formulaContext = useMemo(() => {
    const context: Record<string, number> = {};
    for (const field of fields) {
      const numeric = numericFieldValue(field.fieldType, valueByField.get(field.id));
      if (numeric != null) context[field.name] = numeric;
    }
    return context;
  }, [fields, valueByField]);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["taskFields", workspaceId, listId, spaceId] });
    await queryClient.invalidateQueries({ queryKey: ["taskFieldValues", taskId] });
    await queryClient.invalidateQueries({ queryKey: ["taskFieldColumns"] });
  };

  const createField = async () => {
    setError("");
    try {
      if (!name.trim()) throw new Error("Name the custom field.");
      let config: Record<string, unknown> = {};
      if (fieldType === "formula") {
        const cycle = detectFormulaCycles([
          ...fields.filter((field) => field.fieldType === "formula").map((field) => ({
            name: field.name,
            expression: String(field.config.expression ?? ""),
          })),
          { name: name.trim(), expression },
        ]);
        if (cycle) throw new FormulaError(cycle);
        evaluateFormula(expression, formulaContext);
        config = { expression };
      }
      if (fieldType === "rollup") {
        if (!rollupSource) throw new Error("Choose a field to roll up.");
        config = { aggregation: rollupAgg, sourceFieldId: rollupSource };
      }
      await createCustomField({
        workspaceId,
        spaceId: scope === "space" ? spaceId : null,
        listId: scope === "list" ? listId : null,
        taskType: taskType || null,
        name,
        fieldType,
        config,
        isPinned: pinned,
        isRequired: required,
        hideFromGuests: hideGuests,
        options: optionsText.split(","),
      });
      setName("");
      setExpression("");
      setOptionsText("");
      await refresh();
    } catch (caught) {
      setError(caught instanceof FormulaError ? "Invalid formula" : caught instanceof Error ? caught.message : "Could not create the field.");
    }
  };

  const childTasks = tasks.filter((task) => task.parentTaskId === taskId);
  const autoProgress = (() => {
    const checklist = [
      ...subtasks.map((subtask) => subtask.subTaskStatus === "completed"),
      ...childTasks.map((task) => task.status === "completed"),
    ];
    if (checklist.length === 0) return 0;
    return Math.round((checklist.filter(Boolean).length / checklist.length) * 100);
  })();

  return (
    <section className="mb-8" aria-labelledby="custom-fields-heading">
      <h2 id="custom-fields-heading" className="mb-2 text-base font-semibold text-gray-900">Custom Fields</h2>
      <div className="mb-3 rounded-lg border border-gray-200 p-3">
        <p className="mb-2 text-xs font-medium text-gray-600">Custom Field Manager</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input data-testid="custom-field-name" aria-label="Custom field name" className="h-9 rounded-md border border-gray-200 px-2 text-sm" placeholder="Field name" value={name} onChange={(event) => setName(event.target.value)} />
          <select data-testid="custom-field-type" aria-label="Custom field type" className="h-9 rounded-md border border-gray-200 bg-white px-2 text-sm" value={fieldType} onChange={(event) => setFieldType(event.target.value as CustomFieldType)}>
            {CUSTOM_FIELD_TYPES.map((type) => (
              <option key={type} value={type}>{FIELD_TYPE_LABELS[type]}</option>
            ))}
          </select>
          <select aria-label="Field scope" className="h-9 rounded-md border border-gray-200 bg-white px-2 text-sm" value={scope} onChange={(event) => setScope(event.target.value as "workspace" | "space" | "list")}>
            <option value="workspace">Workspace</option>
            <option value="space">This Space</option>
            <option value="list">This List</option>
          </select>
          <select aria-label="Task type scope" className="h-9 rounded-md border border-gray-200 bg-white px-2 text-sm" value={taskType} onChange={(event) => setTaskType(event.target.value)}>
            <option value="">Any task type</option>
            <option value="task">Task</option>
          </select>
          {fieldType === "dropdown" || fieldType === "labels" ? (
            <input aria-label="Field options" className="h-9 rounded-md border border-gray-200 px-2 text-sm sm:col-span-2" placeholder="Options, comma separated" value={optionsText} onChange={(event) => setOptionsText(event.target.value)} />
          ) : null}
          {fieldType === "formula" ? (
            <input data-testid="custom-field-expression" aria-label="Formula expression" className="h-9 rounded-md border border-gray-200 px-2 text-sm sm:col-span-2" placeholder="{Points} * 2" value={expression} onChange={(event) => setExpression(event.target.value)} />
          ) : null}
          {fieldType === "rollup" ? (
            <>
              <select aria-label="Rollup aggregation" className="h-9 rounded-md border border-gray-200 bg-white px-2 text-sm" value={rollupAgg} onChange={(event) => setRollupAgg(event.target.value as typeof rollupAgg)}>
                <option value="sum">Sum</option>
                <option value="avg">Average</option>
                <option value="min">Min</option>
                <option value="max">Max</option>
                <option value="count">Count</option>
              </select>
              <select aria-label="Rollup source field" className="h-9 rounded-md border border-gray-200 bg-white px-2 text-sm" value={rollupSource} onChange={(event) => setRollupSource(event.target.value)}>
                <option value="">Source field</option>
                {fields.filter((field) => CALC_TYPES.has(field.fieldType)).map((field) => (
                  <option key={field.id} value={field.id}>{field.name}</option>
                ))}
              </select>
            </>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-gray-700">
          <label className="flex items-center gap-1"><input type="checkbox" checked={pinned} onChange={(event) => setPinned(event.target.checked)} /> Pin</label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={required} onChange={(event) => setRequired(event.target.checked)} /> Require</label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={hideGuests} onChange={(event) => setHideGuests(event.target.checked)} /> Hide from guests</label>
          <button type="button" data-testid="custom-field-save" disabled={!workspaceId} className="ml-auto h-8 rounded-md bg-gray-900 px-3 text-xs font-semibold text-white disabled:opacity-50" onClick={() => void createField()}>Create field</button>
        </div>
        {error ? <p data-testid="custom-field-error" className="mt-2 text-xs text-red-600" role="alert">{error}</p> : null}
      </div>
      <div className="space-y-3">
        {fields.map((field) => {
          const raw = valueByField.get(field.id);
          const missing = field.isRequired && (raw == null || raw === "" || (Array.isArray(raw) && raw.length === 0));
          const formulaResult = field.fieldType === "formula"
            ? (() => {
                try {
                  return String(evaluateFormula(String(field.config.expression ?? ""), formulaContext));
                } catch {
                  return "Invalid formula";
                }
              })()
            : null;
          const relatedIds = fields
            .filter((item) => item.fieldType === "relationship" || item.fieldType === "tasks")
            .flatMap((item) => (Array.isArray(valueByField.get(item.id)) ? (valueByField.get(item.id) as string[]) : []));
          const rollupValues = field.fieldType === "rollup"
            ? columnValues
                .filter((row) => row.fieldId === String(field.config.sourceFieldId) && (relatedIds.length === 0 || relatedIds.includes(row.taskId)))
                .map((row) => row.value)
            : [];
          const rollupResult = field.fieldType === "rollup"
            ? evaluateRollup(rollupValues, (field.config.aggregation as "sum") || "sum")
            : null;
          const calcValues = columnValues.filter((row) => row.fieldId === field.id).map((row) => row.value);
          return (
            <div key={field.id} className="rounded-lg border border-gray-200 p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium text-gray-900">
                  {field.isPinned ? "📌 " : ""}
                  {field.name}
                  {field.isRequired ? " *" : ""}
                </p>
                <span className="text-[11px] text-gray-500">{FIELD_TYPE_LABELS[field.fieldType]}</span>
                <span className="text-[11px] text-gray-400">{field.listId ? "List" : field.spaceId ? "Space" : "Workspace"}{field.taskType ? ` · ${field.taskType}` : ""}{field.hideFromGuests ? " · Hidden from guests" : ""}</span>
                <div className="ml-auto flex flex-wrap gap-1">
                  <button type="button" className="rounded border border-gray-200 px-1.5 text-[11px]" onClick={() => void moveCustomField(field, -1, fields).then(refresh)}>Up</button>
                  <button type="button" className="rounded border border-gray-200 px-1.5 text-[11px]" onClick={() => void moveCustomField(field, 1, fields).then(refresh)}>Down</button>
                  <button type="button" className="rounded border border-gray-200 px-1.5 text-[11px]" onClick={() => void updateCustomField(field.id, { isPinned: !field.isPinned }).then(refresh)}>{field.isPinned ? "Unpin" : "Pin"}</button>
                  <button type="button" className="rounded border border-gray-200 px-1.5 text-[11px]" onClick={() => void updateCustomField(field.id, { isRequired: !field.isRequired }).then(refresh)}>{field.isRequired ? "Optional" : "Require"}</button>
                  <button type="button" className="rounded border border-gray-200 px-1.5 text-[11px]" onClick={() => void updateCustomField(field.id, { hideFromGuests: !field.hideFromGuests }).then(refresh)}>{field.hideFromGuests ? "Show guests" : "Hide guests"}</button>
                  <button type="button" className="rounded border border-red-200 px-1.5 text-[11px] text-red-600" onClick={() => void deleteCustomField(field.id).then(refresh)}>Delete</button>
                </div>
              </div>
              {field.fieldType === "formula" ? (
                <p data-testid={`formula-result-${field.name}`} className="text-sm text-gray-800">{formulaResult}</p>
              ) : field.fieldType === "rollup" ? (
                <p className="text-sm text-gray-800">Rollup {String(field.config.aggregation || "sum")}: {rollupResult ?? "—"}</p>
              ) : field.fieldType === "progress_auto" ? (
                <p className="text-sm text-gray-800">Auto progress {autoProgress}%</p>
              ) : field.fieldType === "voting" ? (
                <button
                  type="button"
                  className="rounded-md border border-gray-200 px-2 py-1 text-xs"
                  onClick={() => {
                    const votes = Array.isArray(raw) ? raw.map(String) : [];
                    if (!userId) return;
                    const next = votes.includes(userId) ? votes.filter((id) => id !== userId) : [...votes, userId];
                    void upsertFieldValue(field.id, taskId, next).then(refresh);
                  }}
                >
                  Vote · {Array.isArray(raw) ? raw.length : 0}
                </button>
              ) : (
                <FieldEditor
                  field={field}
                  value={raw}
                  options={options.filter((option) => option.fieldId === field.id)}
                  members={members}
                  tasks={tasks.filter((task) => task.id !== taskId)}
                  attachments={attachments}
                  onSave={(next) => void upsertFieldValue(field.id, taskId, next).then(refresh)}
                />
              )}
              {missing ? <p className="mt-1 text-xs text-amber-700">This field is required.</p> : null}
              {CALC_TYPES.has(field.fieldType) ? (
                <p className="mt-2 text-[11px] text-gray-500">
                  Sum {columnCalculation(calcValues, "sum") ?? "—"} · Avg {columnCalculation(calcValues, "avg") ?? "—"} · Min {columnCalculation(calcValues, "min") ?? "—"} · Max {columnCalculation(calcValues, "max") ?? "—"} · Count {columnCalculation(calcValues, "count") ?? 0}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
