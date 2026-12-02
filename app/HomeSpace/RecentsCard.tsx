"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import Link from "next/link";
import CardContainer from "./Components/CardContainer";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { getRecents } from "@/lib/supabase/hierarchy";

export default function RecentsCard() {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId = (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const recents = useQuery({
    queryKey: ["homeRecents", workspaceId],
    queryFn: () => getRecents(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const items = recents.data ?? [];

  return (
    <CardContainer title="Recents" NumberIcons={3} height="360px">
      <div data-testid="recents-card" className="h-[300px] overflow-y-auto">
        {items.length === 0 ? (
          <p className="px-4 py-3 text-sm text-cu-text-muted">No recent items yet.</p>
        ) : (
          items.map((item) => (
            <Link
              key={item.id}
              href={
                item.entityType === "task"
                  ? `/t/${item.entityId}`
                  : item.entityType === "list"
                    ? `/${workspaceId}/l/${item.entityId}`
                    : `/${workspaceId}/home`
              }
              data-testid="recent-item"
              className="block truncate px-4 py-1.5 text-sm text-cu-text hover:bg-cu-hover"
            >
              {item.label || item.entityType}
            </Link>
          ))
        )}
      </div>
    </CardContainer>
  );
}
