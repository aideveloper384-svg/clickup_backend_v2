"use client";

import { useState } from "react";
import { Icons } from "@/icons/icons";
import SearchResults from "./components/SearchResults/SearchResults";

interface SearchModalProps {
  onClose?: () => void;
}

export default function SearchModal({ onClose }: SearchModalProps) {
  const [query, setQuery] = useState("");
  const [filterKind, setFilterKind] = useState<"all" | "task" | "list" | "space" | "subtask" | "comment" | "person">("all");
  const [assigneeId, setAssigneeId] = useState("");

  return (
    <div className="flex flex-col w-full min-h-0">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-cu-border">
        <Icons.SearchIcon className="text-[16px] text-cu-text-muted shrink-0" />
        <input
          type="text"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search tasks, lists, and spaces in this workspace..."
          className="flex-1 min-w-0 bg-transparent text-sm font-medium text-cu-text placeholder:text-cu-text-muted focus:outline-none"
        />
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="rounded-md p-1 text-cu-text-muted hover:bg-cu-hover"
          >
            <Icons.CloseIcon className="text-[14px]" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5 px-4 py-2 border-b border-cu-border bg-cu-surface overflow-x-auto">
        {(
          [
            { id: "all", label: "All" },
            { id: "task", label: "Tasks" },
            { id: "list", label: "Lists" },
            { id: "space", label: "Spaces" },
            { id: "subtask", label: "Subtasks" },
            { id: "comment", label: "Comments" },
            { id: "person", label: "People" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterKind(tab.id)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors shrink-0 ${
              filterKind === tab.id
                ? "bg-cu-accent text-white"
                : "text-cu-text-secondary hover:bg-cu-hover"
            }`}
          >
            {tab.label}
          </button>
        ))}
        <input data-testid="search-assignee" aria-label="Assignee filter" value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)} placeholder="Assignee id" className="h-7 w-28 rounded border border-cu-border px-1 text-xs" />
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar max-h-[380px] p-2">
        <SearchResults
          query={query}
          filterKind={filterKind}
          assigneeId={assigneeId}
          onRecent={setQuery}
          onSelect={onClose}
        />
      </div>
    </div>
  );
}
