"use client";

import React, { createContext, useContext, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  EMPTY_VIEW_QUERY,
  GroupBy,
  SortDirection,
  SortField,
  ViewFilter,
  ViewQuery,
  ViewType,
} from "@/lib/views/viewState";
import { createSavedView, deleteSavedView, listSavedViews, SavedViewRecord } from "@/lib/supabase/views";

type ViewControlsValue = ViewQuery & {
  savedViews: SavedViewRecord[];
  selectedId: string;
  subgroup: GroupBy;
  setFilter: (filter: ViewQuery["filter"]) => void;
  setStatus: (status: string) => void;
  setPriority: (priority: string) => void;
  setSearch: (search: string) => void;
  setSortField: (field: SortField) => void;
  setSortDirection: (direction: SortDirection) => void;
  setGroupBy: (groupBy: GroupBy) => void;
  setSubgroup: (subgroup: GroupBy) => void;
  setSorts: (sorts: ViewQuery["sorts"]) => void;
  saveView: (name: string, viewType: ViewType, pinned: boolean) => Promise<void>;
  removeView: (viewId: string) => Promise<void>;
  applyView: (view: SavedViewRecord) => void;
  message: string;
};

const ViewControlsContext = createContext<ViewControlsValue | null>(null);

export function useViewControls() {
  return useContext(ViewControlsContext);
}

export function ViewControlsProvider({
  workspaceId,
  listId,
  children,
}: {
  workspaceId: string;
  listId: string;
  children: React.ReactNode;
}) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState<ViewQuery>(EMPTY_VIEW_QUERY);
  const [selectedId, setSelectedId] = useState("");
  const [message, setMessage] = useState("");
  const saved = useQuery({
    queryKey: ["savedViews", listId],
    queryFn: () => listSavedViews(listId),
    enabled: Boolean(listId),
  });

  const value = useMemo<ViewControlsValue>(() => {
    const patch = (next: Partial<ViewQuery>) => setQuery((current) => ({ ...current, ...next }));
    return {
      ...query,
      subgroup: query.subgroup ?? "none",
      savedViews: saved.data ?? [],
      selectedId,
      message,
      setFilter: (filter: ViewFilter) => patch({ filter }),
      setStatus: (status) => patch({ filter: { ...query.filter, status } }),
      setPriority: (priority) => patch({ filter: { ...query.filter, priority } }),
      setSearch: (search) => patch({ filter: { ...query.filter, search } }),
      setSortField: (sortField) => patch({ sortField }),
      setSortDirection: (sortDirection) => patch({ sortDirection }),
      setGroupBy: (groupBy) => patch({ groupBy }),
      setSubgroup: (subgroup) => patch({ subgroup }),
      setSorts: (sorts) => patch({ sorts }),
      saveView: async (name, viewType, pinned) => {
        if (!workspaceId || !listId) return;
        await createSavedView({
          workspaceId,
          listId,
          name,
          viewType,
          filter: query.filter,
          sortField: query.sortField,
          sortDirection: query.sortDirection,
          groupBy: query.groupBy,
          isPinned: pinned,
        });
        await queryClient.invalidateQueries({ queryKey: ["savedViews", listId] });
      },
      removeView: async (viewId) => {
        await deleteSavedView(viewId);
        await queryClient.invalidateQueries({ queryKey: ["savedViews", listId] });
      },
      applyView: (view) => {
        setSelectedId(view.id);
        const sorts = Array.isArray(view.config.sorts) ? (view.config.sorts as ViewQuery["sorts"]) : undefined;
        setQuery({
          filter: view.filter,
          sortField: view.sortField,
          sortDirection: view.sortDirection,
          sorts,
          groupBy: view.groupBy,
          subgroup: (view.config.subgroup as GroupBy) || "none",
        });
        setMessage(view.viewType);
      },
    };
  }, [listId, message, query, queryClient, saved.data, selectedId, workspaceId]);

  return <ViewControlsContext.Provider value={value}>{children}</ViewControlsContext.Provider>;
}
