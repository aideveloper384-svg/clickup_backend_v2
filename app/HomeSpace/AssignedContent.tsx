"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import Link from "next/link";
import CardContainer from "./Components/CardContainer";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { listAssignedToMe } from "@/lib/supabase/homeCards";

export default function AssignedContent() {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId = (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const assigned = useQuery({
    queryKey: ["assignedToMe", workspaceId],
    queryFn: () => listAssignedToMe(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const tasks = assigned.data ?? [];

  return (
    <CardContainer title="Assigned to me" NumberIcons={3} height="360px">
      <div data-testid="assigned-card" className="h-[300px] overflow-y-auto">
        {tasks.length === 0 ? (
          <p className="px-4 py-3 text-sm text-cu-text-muted">No tasks are assigned to you.</p>
        ) : (
          tasks.slice(0, 12).map((task) => (
            <Link
              key={task.id}
              href={`/t/${task.id}`}
              data-testid="assigned-task"
              className="block truncate px-4 py-1.5 text-sm text-cu-text hover:bg-cu-hover"
            >
              {task.taskName}
            </Link>
          ))
        )}
      </div>
    </CardContainer>
  );
}
