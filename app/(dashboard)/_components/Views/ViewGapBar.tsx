"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useViewControls } from "./ViewControls";
import { duplicateSavedView, patchSavedView, reorderSavedViews } from "@/lib/supabase/views";
import { issueViewShare, revokeViewShare } from "@/lib/supabase/productivity";
import { createClient } from "@/lib/supabase/client";
import { FilterRule, SortDirection, SortField, tasksToCsv } from "@/lib/views/viewState";
import { useTasksQuery } from "@/hooks/useTaskQuery";
import { useData } from "@/context/DataProvider/DataProvider";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { useCurrentAuthUser } from "@/hooks/useCurrentAuthUser";
import { Task } from "@/app/server-actions/types";

const ICONS = ["check", "list", "board", "calendar", "flag", "star"];
const EXTRA = ["timeline", "workload", "map", "activity", "everything", "embed"] as const;

export default function ViewGapBar({
  activeView,
  onSelectView,
}: {
  activeView: string;
  onSelectView?: (view: string) => void;
}) {
  const controls = useViewControls();
  const queryClient = useQueryClient();
  const { workspaceId } = useGetCurrentWorkspace();
  const { userId } = useCurrentAuthUser();
  const { spaceId, listId } = useData();
  const tasks = useTasksQuery(workspaceId || "", spaceId, listId);
  const [ruleField, setRuleField] = useState<FilterRule["field"]>("status");
  const [ruleValue, setRuleValue] = useState("To do");
  const [filterName, setFilterName] = useState("");
  const [notice, setNotice] = useState("");
  const filters = useQuery({
    queryKey: ["savedFilters", listId],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("saved_filters").select("id, name, filters").eq("list_id", listId);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    enabled: Boolean(listId),
  });
  const fieldDefs = useQuery({
    queryKey: ["gapFields", listId],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("custom_field_definitions").select("id, name, field_type").or(listId ? `list_id.eq.${listId},list_id.is.null` : "list_id.is.null");
      if (error) throw new Error(error.message);
      return (data ?? []).filter((field) => ["text", "number", "date", "checkbox", "dropdown"].includes(String(field.field_type)));
    },
    enabled: Boolean(listId),
  });
  const taskIds = (tasks.data ?? []).map((task) => task.id).filter((id): id is string => Boolean(id));
  const fieldValues = useQuery({
    queryKey: ["gapFieldValues", taskIds.join(",")],
    queryFn: async () => {
      if (taskIds.length === 0) return [];
      const supabase = createClient();
      const { data, error } = await supabase.from("custom_field_values").select("task_id, field_id, value").in("task_id", taskIds);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    enabled: taskIds.length > 0,
  });
  const role = useQuery({
    queryKey: ["workspaceRole", workspaceId, userId],
    queryFn: async () => {
      const supabase = createClient();
      const { data } = await supabase.from("workspace_members").select("role").eq("workspace_id", workspaceId).eq("user_id", userId).maybeSingle();
      return String(data?.role ?? "");
    },
    enabled: Boolean(workspaceId && userId),
  });
  if (!controls) return null;
  const selected = controls.savedViews.find((view) => view.id === controls.selectedId) ?? controls.savedViews[0];
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["savedViews", listId] });

  const saveConfig = async (patch: Record<string, unknown>) => {
    if (!selected) return;
    await patchSavedView(selected.id, { config: { ...selected.config, ...patch }, filters: controls.filter });
    await refresh();
  };

  const isAdmin = role.data === "ADMIN" || role.data === "OWNER";
  const canConfigure = !selected || selected.visibility !== "protected" || selected.createdBy === userId || isAdmin;
  const canDelete = !selected || (selected.visibility === "required" ? isAdmin : selected.visibility !== "protected" || selected.createdBy === userId || isAdmin);
  const locked = !canConfigure;

  const persistFilter = (next: typeof controls.filter) => {
    controls.setFilter(next);
    if (selected && canConfigure) void patchSavedView(selected.id, { filters: next }).then(refresh);
  };

  const addRule = () => {
    if (!ruleValue.trim()) return;
    persistFilter({ ...controls.filter, rules: [...(controls.filter.rules ?? []), { field: ruleField, value: ruleValue }] });
  };

  return (
    <div className="flex flex-col gap-2 border-b border-cu-border px-3 py-2 text-[11px]">
      <div className="flex flex-wrap items-center gap-1">
        {EXTRA.map((view) => (
          <button key={view} type="button" data-testid={`view-tab-${view}`} className="rounded border border-cu-border px-1.5 py-0.5 capitalize" onClick={() => onSelectView?.(view)}>
            {view}
          </button>
        ))}
        <button type="button" data-testid="me-mode" disabled={locked} className="rounded border border-cu-border px-1.5 py-0.5" onClick={() => persistFilter({ ...controls.filter, me: !controls.filter.me })}>
          {controls.filter.me ? "Me mode on" : "Me mode"}
        </button>
        <button type="button" data-testid="hide-closed" disabled={locked} className="rounded border border-cu-border px-1.5 py-0.5" onClick={() => persistFilter({ ...controls.filter, hideClosed: !controls.filter.hideClosed })}>
          {controls.filter.hideClosed ? "Show closed" : "Hide closed"}
        </button>
        <select data-testid="subtask-mode" aria-label="Subtask display" disabled={locked} value={String(selected?.config.subtaskMode ?? "collapsed")} onChange={(event) => void saveConfig({ subtaskMode: event.target.value })} className="h-6 rounded border border-cu-border">
          <option value="collapsed">Subtasks collapsed</option>
          <option value="expanded">Subtasks expanded</option>
          <option value="separate">Subtasks as rows</option>
        </select>
        <select data-testid="subgroup" aria-label="Subgroup" disabled={locked} value={controls.subgroup ?? "none"} onChange={(event) => { controls.setSubgroup(event.target.value as "none" | "status" | "priority"); void saveConfig({ subgroup: event.target.value }); }} className="h-6 rounded border border-cu-border">
          <option value="none">No subgroup</option>
          <option value="priority">Subgroup priority</option>
          <option value="status">Subgroup status</option>
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-1" data-testid="filter-builder">
        <select aria-label="Rule field" disabled={locked} value={ruleField} onChange={(event) => setRuleField(event.target.value as FilterRule["field"])} className="h-6 rounded border border-cu-border">
          <option value="status">Status</option>
          <option value="assignee">Assignee</option>
          <option value="priority">Priority</option>
          <option value="due">Due date</option>
          <option value="tag">Tag</option>
          <option value="custom">Custom field</option>
        </select>
        <input data-testid="filter-rule-value" aria-label="Rule value" disabled={locked} value={ruleValue} onChange={(event) => setRuleValue(event.target.value)} className="h-6 w-28 rounded border border-cu-border px-1" />
        <button type="button" data-testid="filter-rule-add" disabled={locked} className="rounded border border-cu-border px-1.5 py-0.5" onClick={addRule}>Add rule</button>
        <button type="button" data-testid="filter-logic" disabled={locked} className="rounded border border-cu-border px-1.5 py-0.5" onClick={() => persistFilter({ ...controls.filter, logic: controls.filter.logic === "or" ? "and" : "or" })}>
          {controls.filter.logic === "or" ? "OR" : "AND"}
        </button>
        {(controls.filter.rules ?? []).map((rule, index) => (
          <button key={`${rule.field}-${index}`} type="button" disabled={locked} className="rounded bg-cu-accent-soft px-1.5 py-0.5" onClick={() => persistFilter({ ...controls.filter, rules: (controls.filter.rules ?? []).filter((_, item) => item !== index) })}>
            {rule.field}:{rule.value} ×
          </button>
        ))}
        <input data-testid="saved-filter-name" aria-label="Saved filter name" value={filterName} onChange={(event) => setFilterName(event.target.value)} className="h-6 w-28 rounded border border-cu-border px-1" placeholder="Filter name" />
        <button type="button" data-testid="saved-filter-save" disabled={locked} onClick={() => void (async () => {
          const supabase = createClient();
          const { data: user } = await supabase.auth.getUser();
          if (!user.user || !listId || !workspaceId) return;
          await supabase.from("saved_filters").insert({ workspace_id: workspaceId, list_id: listId, user_id: user.user.id, name: filterName || "Filter", filters: controls.filter });
          setFilterName("");
          await queryClient.invalidateQueries({ queryKey: ["savedFilters", listId] });
        })()}>Save filter</button>
        {(filters.data ?? []).map((row) => (
          <span key={String(row.id)} className="inline-flex gap-1">
            <button type="button" data-testid="saved-filter" disabled={locked} onClick={() => controls.setFilter(row.filters as typeof controls.filter)}>{String(row.name)}</button>
            <button type="button" aria-label={`Delete filter ${String(row.name)}`} onClick={() => void supabaseDelete(String(row.id), listId, queryClient)}>×</button>
          </span>
        ))}
      </div>
      {selected ? (
        <div className="flex flex-wrap items-center gap-1">
          <span>{selected.icon} {selected.name}</span>
          <button type="button" data-testid="view-reorder-up" onClick={() => void moveView(controls.savedViews, selected.id, -1, listId, queryClient)}>Move view up</button>
          <button type="button" data-testid="view-delete" disabled={!canDelete} onClick={() => { if (window.confirm(`Delete ${selected.name}?`)) void controls.removeView(selected.id); }}>Delete view</button>
          <button type="button" data-testid="view-favorite" disabled={locked} onClick={() => void patchSavedView(selected.id, { is_favorite: !selected.isFavorite }).then(refresh)}>
            {selected.isFavorite ? "Unfavorite" : "Favorite"}
          </button>
          <button type="button" data-testid="view-duplicate" disabled={locked} onClick={() => void duplicateSavedView(selected.id).then(refresh)}>Duplicate</button>
          <select data-testid="view-visibility" aria-label="View visibility" disabled={!canConfigure} value={selected.visibility} onChange={(event) => void patchSavedView(selected.id, { visibility: event.target.value }).then(refresh)}>
            <option value="private">Private</option>
            <option value="default">Default</option>
            <option value="protected">Protected</option>
            <option value="required">Required</option>
          </select>
          <select data-testid="view-icon" aria-label="View icon" disabled={!canConfigure} value={selected.icon} onChange={(event) => void patchSavedView(selected.id, { icon: event.target.value }).then(refresh)}>
            {ICONS.map((icon) => <option key={icon}>{icon}</option>)}
          </select>
          <button type="button" onClick={() => void issueViewShare(selected.id).then((token) => setNotice(`/share/${token}`))}>Share</button>
          <button type="button" onClick={() => void revokeViewShare(selected.id).then(() => setNotice("Share revoked"))}>Revoke</button>
          <label>Embed
            <input data-testid="embed-url" aria-label="Embed URL" disabled={locked} defaultValue={String(selected.config.embedUrl ?? "")} className="ml-1 h-6 w-40 rounded border border-cu-border px-1" onBlur={(event) => {
              const value = event.target.value.trim();
              if (value && !value.startsWith("https://")) return;
              void saveConfig({ embedUrl: value });
            }} />
          </label>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-1">
        <label>Sort
          <select data-testid="sort-field-1" aria-label="First sort field" disabled={locked} className="ml-1 h-6 rounded border border-cu-border" value={controls.sorts?.[0]?.field ?? controls.sortField} onChange={(event) => {
            const sorts = [{ field: event.target.value as SortField, direction: controls.sorts?.[0]?.direction ?? controls.sortDirection }, controls.sorts?.[1] ?? { field: "name" as SortField, direction: "asc" as SortDirection }];
            controls.setSorts(sorts);
            void saveConfig({ sorts });
          }}>
            <option value="position">Position</option>
            <option value="name">Name</option>
            <option value="due">Due</option>
          </select>
          <select data-testid="sort-dir-1" aria-label="First sort direction" disabled={locked} className="h-6 rounded border border-cu-border" value={controls.sorts?.[0]?.direction ?? controls.sortDirection} onChange={(event) => {
            const sorts = [{ field: controls.sorts?.[0]?.field ?? controls.sortField, direction: event.target.value as SortDirection }, controls.sorts?.[1] ?? { field: "name" as SortField, direction: "asc" as SortDirection }];
            controls.setSorts(sorts);
            void saveConfig({ sorts });
          }}>
            <option value="asc">Asc</option>
            <option value="desc">Desc</option>
          </select>
          <select data-testid="sort-field-2" aria-label="Second sort field" disabled={locked} className="h-6 rounded border border-cu-border" value={controls.sorts?.[1]?.field ?? "name"} onChange={(event) => {
            const sorts = [controls.sorts?.[0] ?? { field: controls.sortField, direction: controls.sortDirection }, { field: event.target.value as SortField, direction: controls.sorts?.[1]?.direction ?? "asc" }];
            controls.setSorts(sorts);
            void saveConfig({ sorts });
          }}>
            <option value="position">Position</option>
            <option value="name">Name</option>
            <option value="due">Due</option>
          </select>
          <select data-testid="sort-dir-2" aria-label="Second sort direction" disabled={locked} className="h-6 rounded border border-cu-border" value={controls.sorts?.[1]?.direction ?? "asc"} onChange={(event) => {
            const sorts = [controls.sorts?.[0] ?? { field: controls.sortField, direction: controls.sortDirection }, { field: controls.sorts?.[1]?.field ?? "name", direction: event.target.value as SortDirection }];
            controls.setSorts(sorts);
            void saveConfig({ sorts });
          }}>
            <option value="asc">Asc</option>
            <option value="desc">Desc</option>
          </select>
        </label>
        <label>WIP
          {["To do", "In Progress", "Completed"].map((status) => (
            <input key={status} data-testid={status === "To do" ? "wip-limit" : `wip-limit-${status}`} aria-label={`WIP ${status}`} disabled={locked} type="number" min={0} defaultValue={Number((selected?.config.wip as Record<string, number> | undefined)?.[status] ?? 0)} className="ml-1 h-6 w-14 rounded border border-cu-border px-1" onBlur={(event) => void saveConfig({ wip: { ...(selected?.config.wip as Record<string, number> | undefined), [status]: Number(event.target.value) } })} />
          ))}
        </label>
        {["status", "due", "priority", ...(fieldDefs.data ?? []).map((field) => `field:${String(field.id)}`)].map((column) => (
          <button key={column} type="button" disabled={locked} data-testid={`column-toggle-${column}`} onClick={() => {
            const current = selected?.config.columns && typeof selected.config.columns === "object" ? selected.config.columns as Record<string, { visible?: boolean; width?: number }> : {};
            void saveConfig({ columns: { ...current, [column]: { ...current[column], visible: current[column]?.visible === false } } });
          }}>{column}</button>
        ))}
        <button type="button" onClick={() => downloadCsv(tasks.data ?? [], selected?.config.columns, fieldDefs.data ?? [], fieldValues.data ?? [])}>CSV</button>
        <button type="button" onClick={() => window.print()}>Print</button>
        {notice ? <span>{notice}</span> : null}
      </div>
    </div>
  );
}

function downloadCsv(
  tasks: Task[],
  columns: unknown,
  fields: { id: string; name: string }[],
  values: { task_id: string; field_id: string; value: unknown }[]
) {
  const settings = columns && typeof columns === "object" ? columns as Record<string, { visible?: boolean }> : {};
  const hidden = [
    settings.status?.visible === false ? "Status" : "",
    settings.due?.visible === false ? "Due" : "",
    settings.priority?.visible === false ? "Priority" : "",
    ...fields.filter((field) => settings[`field:${field.id}`]?.visible === false).map((field) => field.name),
  ].filter(Boolean);
  const visibleFields = fields.filter((field) => settings[`field:${field.id}`]?.visible !== false);
  const csv = tasksToCsv(tasks.map((task) => ({
    taskName: task.taskName,
    status: task.status,
    priority: String(task.priority ?? ""),
    dueDate: task.dueDate,
    assigneeIds: task.assignees.map((person) => person.signUpFullName || person.id),
    tagNames: (task.tags ?? []).map((tag) => tag.name),
    customValues: Object.fromEntries(visibleFields.map((field) => {
      const row = values.find((value) => String(value.task_id) === task.id && String(value.field_id) === String(field.id));
      return [field.name, row?.value == null ? "" : String(row.value)];
    })),
  })), visibleFields.map((field) => ({
    header: field.name,
    value: (task: { customValues?: Record<string, string> }) => task.customValues?.[field.name] ?? "",
  })), hidden);
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "tasks.csv";
  link.click();
  URL.revokeObjectURL(url);
}

async function moveView(views: { id: string }[], id: string, direction: -1 | 1, listId: string, queryClient: ReturnType<typeof useQueryClient>) {
  const ids = views.map((view) => view.id);
  const index = ids.indexOf(id);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= ids.length) return;
  const copy = [...ids];
  const [item] = copy.splice(index, 1);
  copy.splice(next, 0, item);
  await reorderSavedViews(copy);
  await queryClient.invalidateQueries({ queryKey: ["savedViews", listId] });
}

async function supabaseDelete(id: string, listId: string, queryClient: ReturnType<typeof useQueryClient>) {
  const supabase = createClient();
  await supabase.from("saved_filters").delete().eq("id", id);
  await queryClient.invalidateQueries({ queryKey: ["savedFilters", listId] });
}
