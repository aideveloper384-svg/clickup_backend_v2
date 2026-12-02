"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Icons } from "@/icons/icons";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { useData } from "@/context/DataProvider/DataProvider";
import {
  searchWorkspaceContent,
  type WorkspaceSearchHit,
} from "@/lib/supabase/data";
import { listRecentSearches, rememberSearch } from "@/lib/supabase/productivity";

interface SearchResultsProps {
  query?: string;
  filterKind?: "all" | "task" | "list" | "space" | "subtask" | "comment" | "person";
  assigneeId?: string;
  onSelect?: () => void;
  onRecent?: (query: string) => void;
}

export default function SearchResults({
  query = "",
  filterKind = "all",
  assigneeId = "",
  onSelect,
  onRecent,
}: SearchResultsProps) {
  const params = useParams();
  const router = useRouter();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const { setSpaceId, setListId } = useData();

  const [hits, setHits] = useState<WorkspaceSearchHit[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [cursor, setCursor] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!workspaceId) return;
    void listRecentSearches(workspaceId).then(setRecent).catch(() => undefined);
  }, [workspaceId]);

  useEffect(() => {
    let cancelled = false;
    if (!workspaceId) {
      setHits([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    setCursor(0);
    const timer = setTimeout(() => {
      if (query.trim().length >= 2) void rememberSearch(workspaceId, query).catch(() => undefined);
      void listRecentSearches(workspaceId).then(setRecent).catch(() => undefined);
      searchWorkspaceContent(workspaceId, query, assigneeId)
        .then((results) => {
          if (!cancelled) {
            setHits(results);
            setLoading(false);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : "Search failed.");
            setLoading(false);
          }
        });
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [assigneeId, workspaceId, query]);

  const visibleHits =
    filterKind === "all" ? hits : hits.filter((hit) => hit.kind === filterKind);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setCursor((value) => Math.min(visibleHits.length - 1, value + 1));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setCursor((value) => Math.max(0, value - 1));
      } else if (event.key === "Enter" && visibleHits[cursor]) {
        handleNavigate(visibleHits[cursor]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cursor, visibleHits]);

  const handleNavigate = (hit: WorkspaceSearchHit) => {
    if (hit.spaceId) {
      setSpaceId(hit.spaceId);
      localStorage.setItem("spaceId", hit.spaceId);
    }
    if (hit.listId) {
      setListId(hit.listId);
      localStorage.setItem("listId", hit.listId);
    }
    onSelect?.();
    router.push(hit.href);
  };

  const recentButtons = recent.map((item) => (
    <button key={item} type="button" data-testid="recent-search" className="block text-xs text-cu-text-muted" onClick={() => onRecent?.(item)}>{item}</button>
  ));

  if (loading) {
    return (
      <div className="space-y-2 p-2">
        {recentButtons}
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="h-10 rounded-lg bg-cu-hover animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 text-center text-xs text-red-500">{error}</div>
    );
  }

  if (visibleHits.length === 0) {
    return (
      <div className="p-6 text-center text-xs text-cu-text-muted">
        {recentButtons}
        <p>No matching tasks, lists, or spaces in this workspace.</p>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {recentButtons}
      {visibleHits.map((hit, index) => (
        <button
          key={`${hit.kind}-${hit.id}`}
          type="button"
          data-testid="search-hit"
          data-title={hit.title}
          className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors ${index === cursor ? "bg-cu-accent-soft" : "hover:bg-cu-hover"}`}
          onClick={() => handleNavigate(hit)}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-cu-surface border border-cu-border text-cu-text-secondary">
              {hit.kind === "task" ? (
                <Icons.CheckCircleIcon className="text-[14px] text-cu-accent" />
              ) : hit.kind === "list" ? (
                <Icons.ListOutline className="text-[14px]" />
              ) : (
                <Icons.TbPlanet className="text-[14px]" />
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-cu-text">
                {hit.title}
              </p>
              <p className="truncate text-[11px] text-cu-text-muted">
                {hit.subtitle}
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded border border-cu-border px-1.5 py-0.5 text-[10px] uppercase text-cu-text-muted">
            {hit.kind}
          </span>
        </button>
      ))}
    </div>
  );
}
