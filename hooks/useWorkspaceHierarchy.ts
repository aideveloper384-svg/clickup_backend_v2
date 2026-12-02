"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getFavorites,
  getRecents,
  getSidebarSections,
  getWorkspaceHierarchy,
} from "@/lib/supabase/hierarchy";

export function useWorkspaceHierarchy(workspaceId: string) {
  return useQuery({
    queryKey: ["hierarchy", workspaceId],
    queryFn: () => getWorkspaceHierarchy(workspaceId),
    enabled: Boolean(workspaceId),
  });
}

export function useFavoritesQuery(workspaceId: string) {
  return useQuery({
    queryKey: ["favorites", workspaceId],
    queryFn: () => getFavorites(workspaceId),
    enabled: Boolean(workspaceId),
  });
}

export function useRecentsQuery(workspaceId: string) {
  return useQuery({
    queryKey: ["recents", workspaceId],
    queryFn: () => getRecents(workspaceId),
    enabled: Boolean(workspaceId),
  });
}

export function useSidebarSectionsQuery(workspaceId: string) {
  return useQuery({
    queryKey: ["sidebarSections", workspaceId],
    queryFn: () => getSidebarSections(workspaceId),
    enabled: Boolean(workspaceId),
  });
}

export function useInvalidateHierarchy() {
  const queryClient = useQueryClient();
  return async (workspaceId: string) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["hierarchy", workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ["spaces", workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ["lists"] }),
      queryClient.invalidateQueries({ queryKey: ["favorites", workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ["recents", workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ["sidebarSections", workspaceId] }),
    ]);
  };
}
