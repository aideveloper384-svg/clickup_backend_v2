"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import Link from "next/link";
import CardContainer from "./Components/CardContainer";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { HomeTask, listMyWork } from "@/lib/supabase/homeCards";

const SECTIONS: { key: "todo" | "today" | "overdue" | "upcoming" | "unscheduled"; label: string }[] = [
  { key: "todo", label: "To Do" },
  { key: "today", label: "Today" },
  { key: "overdue", label: "Overdue" },
  { key: "upcoming", label: "Upcoming" },
  { key: "unscheduled", label: "Unscheduled" },
];

function TaskLine({ task }: { task: HomeTask }) {
  return (
    <Link
      href={`/t/${task.id}`}
      data-testid="my-work-task"
      className="block truncate px-4 py-1 text-sm text-cu-text hover:bg-cu-hover"
    >
      {task.taskName}
    </Link>
  );
}

export default function MyWorkContent() {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId = (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const work = useQuery({
    queryKey: ["myWork", workspaceId],
    queryFn: () => listMyWork(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const buckets = work.data;

  return (
    <CardContainer title="My Work" NumberIcons={3} height="360px">
      <div data-testid="my-work-card" className="h-[300px] overflow-y-auto">
        {SECTIONS.map((section) => {
          const tasks = buckets?.[section.key] ?? [];
          return (
            <section key={section.key} className="mt-2">
              <div className="flex items-center gap-2 px-4 text-xs font-semibold text-cu-text-secondary">
                <span>{section.label}</span>
                <span>{tasks.length}</span>
              </div>
              {tasks.slice(0, 5).map((task) => (
                <TaskLine key={`${section.key}-${task.id}`} task={task} />
              ))}
            </section>
          );
        })}
      </div>
    </CardContainer>
  );
}
