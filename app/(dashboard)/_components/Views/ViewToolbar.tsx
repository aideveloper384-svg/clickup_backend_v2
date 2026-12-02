"use client";

import { useState } from "react";
import { ViewType } from "@/lib/views/viewState";
import { useViewControls } from "./ViewControls";

const NYI = ["Critical path", "Baselines", "Workload", "Map", "PDF export"] as const;

export default function ViewToolbar({
  activeView,
  onSelectView,
}: {
  activeView: string;
  onSelectView?: (view: string) => void;
}) {
  const controls = useViewControls();
  const [name, setName] = useState("");
  const [pinned, setPinned] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  if (!controls) return null;

  const save = async () => {
    setError("");
    try {
      if (!name.trim()) throw new Error("Name the saved view.");
      await controls.saveView(name.trim(), (activeView || "list") as ViewType, pinned);
      setName("");
      setPinned(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the view.");
    }
  };

  return (
    <div className="border-b border-cu-border bg-cu-surface px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          data-testid="view-search"
          aria-label="Search within view"
          value={controls.filter.search}
          onChange={(event) => controls.setSearch(event.target.value)}
          placeholder="Search tasks"
          className="h-8 w-36 rounded-md border border-cu-border bg-cu-page px-2 text-xs text-cu-text"
        />
        <select
          data-testid="view-filter-status"
          aria-label="Filter by status"
          value={controls.filter.status}
          onChange={(event) => controls.setStatus(event.target.value)}
          className="h-8 rounded-md border border-cu-border bg-cu-page px-2 text-xs text-cu-text"
        >
          <option value="">Any status</option>
          <option>To do</option>
          <option>In Progress</option>
          <option>Completed</option>
        </select>
        <select
          data-testid="view-filter-priority"
          aria-label="Filter by priority"
          value={controls.filter.priority}
          onChange={(event) => controls.setPriority(event.target.value)}
          className="h-8 rounded-md border border-cu-border bg-cu-page px-2 text-xs text-cu-text"
        >
          <option value="">Any priority</option>
          <option>Urgent</option>
          <option>High</option>
          <option>Normal</option>
          <option>Low</option>
        </select>
        <select
          data-testid="view-sort"
          aria-label="Sort tasks"
          value={`${controls.sortField}:${controls.sortDirection}`}
          onChange={(event) => {
            const [field, direction] = event.target.value.split(":");
            controls.setSortField(field as "position");
            controls.setSortDirection(direction as "asc");
          }}
          className="h-8 rounded-md border border-cu-border bg-cu-page px-2 text-xs text-cu-text"
        >
          <option value="position:asc">Manual order</option>
          <option value="name:asc">Name A–Z</option>
          <option value="name:desc">Name Z–A</option>
          <option value="due:asc">Due date</option>
        </select>
        <select
          data-testid="view-group"
          aria-label="Group tasks"
          value={controls.groupBy}
          onChange={(event) => controls.setGroupBy(event.target.value as "status")}
          className="h-8 rounded-md border border-cu-border bg-cu-page px-2 text-xs text-cu-text"
        >
          <option value="status">Group by status</option>
          <option value="priority">Group by priority</option>
          <option value="none">No grouping</option>
        </select>
        <input
          data-testid="saved-view-name"
          aria-label="Saved view name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Save view as"
          className="h-8 w-32 rounded-md border border-cu-border bg-cu-page px-2 text-xs text-cu-text"
        />
        <label className="flex items-center gap-1 text-xs text-cu-text-secondary">
          <input type="checkbox" checked={pinned} onChange={(event) => setPinned(event.target.checked)} />
          Pin
        </label>
        <button
          type="button"
          data-testid="saved-view-save"
          onClick={() => void save()}
          className="h-8 rounded-md bg-cu-accent px-2 text-xs font-semibold text-white"
        >
          Save view
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        {controls.savedViews.map((view) => (
          <button
            key={view.id}
            type="button"
            data-testid="saved-view"
            data-selected={view.id === controls.selectedId ? "true" : "false"}
            onClick={() => {
              controls.applyView(view);
              onSelectView?.(view.viewType);
            }}
            className="rounded-full border border-cu-border bg-cu-page px-2 py-0.5 text-xs text-cu-text"
          >
            {view.isFavorite ? "★ " : ""}
            {view.icon} {view.isPinned ? "Pinned · " : ""}
            {view.name}
          </button>
        ))}
        {NYI.map((label) => (
          <button
            key={label}
            type="button"
            data-testid={`nyi-${label.toLowerCase().replace(" ", "-")}`}
            onClick={() => setNotice(`${label} is not yet implemented.`)}
            className="rounded-full border border-dashed border-cu-border px-2 py-0.5 text-[11px] text-cu-text-muted"
          >
            {label}
          </button>
        ))}
      </div>
      {error ? <p className="mt-1 text-xs text-red-600" role="alert">{error}</p> : null}
      {notice ? (
        <p data-testid="view-nyi" className="mt-1 text-xs text-amber-700" role="status">
          Not Yet Implemented. {notice}
        </p>
      ) : null}
    </div>
  );
}
