"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { getFavorites } from "@/lib/supabase/hierarchy";
import { listMyWork } from "@/lib/supabase/homeCards";
import { listInbox } from "@/lib/supabase/inbox";
import {
  HOME_CARDS,
  HomeCardKey,
  deleteReminder,
  ensurePersonalList,
  listHomeCardOrder,
  listPersonalPriorities,
  listReminders,
  saveHomeCardOrder,
  savePersonalPriorityOrder,
  updateReminder,
} from "@/lib/supabase/productivity";
import { createClient } from "@/lib/supabase/client";
import { useCurrentAuthUser } from "@/hooks/useCurrentAuthUser";
import { favoriteHref, reminderIsHidden } from "@/lib/views/viewState";
import RecentsCard from "./RecentsCard";
import MyWorkContent from "./MyWorkContent";
import AssignedContent from "./AssignedContent";
import CardContainer from "./Components/CardContainer";

function Lines({ items }: { items: { id: string; label: string; href: string }[] }) {
  if (items.length === 0) return <p className="px-4 py-3 text-sm text-cu-text-muted">Nothing here yet.</p>;
  return (
    <div className="h-[220px] overflow-y-auto">
      {items.slice(0, 8).map((item) => (
        <Link key={item.id} href={item.href} className="block truncate px-4 py-1.5 text-sm text-cu-text hover:bg-cu-hover">
          {item.label}
        </Link>
      ))}
    </div>
  );
}

export default function HomeBoard() {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId = (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const queryClient = useQueryClient();
  const order = useQuery({
    queryKey: ["homeOrder", workspaceId],
    queryFn: () => listHomeCardOrder(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const [keys, setKeys] = useState<HomeCardKey[]>([...HOME_CARDS]);
  useEffect(() => {
    if (order.data) setKeys(order.data);
  }, [order.data]);

  const favorites = useQuery({
    queryKey: ["homeFavorites", workspaceId],
    queryFn: () => getFavorites(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const work = useQuery({
    queryKey: ["myWork", workspaceId],
    queryFn: () => listMyWork(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const { userId } = useCurrentAuthUser();
  const priorities = useQuery({
    queryKey: ["personalPriorities", workspaceId],
    queryFn: () => listPersonalPriorities(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const readableTasks = useQuery({
    queryKey: ["readableTasks", workspaceId],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("tasks").select("id, task_name").is("deleted_at", null).limit(30);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    enabled: Boolean(workspaceId),
  });
  const personalList = useQuery({
    queryKey: ["personalList", workspaceId],
    queryFn: () => ensurePersonalList(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const personalTasks = useQuery({
    queryKey: ["personalListTasks", personalList.data],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("tasks").select("id, task_name").eq("list_id", personalList.data).is("deleted_at", null);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    enabled: Boolean(personalList.data),
  });
  const assignedComments = useQuery({
    queryKey: ["assignedComments", userId],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("comments").select("id, body_text, task_id").eq("assignee_id", userId).is("deleted_at", null).limit(12);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    enabled: Boolean(userId),
  });
  const reminders = useQuery({
    queryKey: ["reminders", workspaceId],
    queryFn: () => listReminders(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const comments = useQuery({
    queryKey: ["inbox", workspaceId],
    queryFn: () => listInbox(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const move = async (key: HomeCardKey, direction: -1 | 1) => {
    const index = keys.indexOf(key);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= keys.length) return;
    const copy = [...keys];
    const [item] = copy.splice(index, 1);
    copy.splice(next, 0, item);
    setKeys(copy);
    await saveHomeCardOrder(workspaceId, copy);
    await queryClient.invalidateQueries({ queryKey: ["homeOrder", workspaceId] });
  };

  const card = (key: HomeCardKey) => {
    if (key === "recents") return <RecentsCard />;
    if (key === "my-work") return <MyWorkContent />;
    if (key === "assigned") return <AssignedContent />;
    if (key === "favorites") {
      return (
        <CardContainer title="Favorites" NumberIcons={3} height="280px">
          <Lines items={(favorites.data ?? []).map((item) => ({ id: item.id, label: item.label || item.entityType, href: favoriteHref(workspaceId, item.entityType, item.entityId) }))} />
        </CardContainer>
      );
    }
    if (key === "priorities") {
      return (
        <CardContainer title="Personal Priorities" NumberIcons={3} height="280px">
          <div className="h-[220px] overflow-y-auto">
            <form className="flex gap-1 px-4 py-1" onSubmit={(event) => {
              event.preventDefault();
              const selected = new FormData(event.currentTarget).get("task");
              if (!selected) return;
              const ids = [...(priorities.data ?? []).map((row) => row.taskId), String(selected)];
              void savePersonalPriorityOrder(workspaceId, ids).then(() => queryClient.invalidateQueries({ queryKey: ["personalPriorities", workspaceId] }));
            }}>
              <select name="task" data-testid="priority-task" aria-label="Task for priorities" className="h-7 min-w-0 flex-1 rounded border border-cu-border text-xs">
                {(readableTasks.data ?? []).map((task) => <option key={String(task.id)} value={String(task.id)}>{String(task.task_name)}</option>)}
              </select>
              <button type="submit" data-testid="priority-add" className="rounded border border-cu-border px-2 text-xs">Add</button>
            </form>
            {(priorities.data ?? []).map((item, index) => (
              <div key={item.taskId} draggable onDragStart={(event) => event.dataTransfer.setData("text/plain", String(index))} onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
                event.preventDefault();
                const from = Number(event.dataTransfer.getData("text/plain"));
                const ids = (priorities.data ?? []).map((row) => row.taskId);
                const [moved] = ids.splice(from, 1);
                ids.splice(index, 0, moved);
                void savePersonalPriorityOrder(workspaceId, ids).then(() => queryClient.invalidateQueries({ queryKey: ["personalPriorities", workspaceId] }));
              }} className="flex items-center justify-between px-4 py-1 text-sm">
                <Link href={`/t/${item.taskId}`}>{item.taskName}</Link>
              </div>
            ))}
          </div>
        </CardContainer>
      );
    }
    if (key === "personal-list") {
      return (
        <CardContainer title="Personal List" NumberIcons={3} height="280px">
          <Lines items={(personalTasks.data ?? []).map((task) => ({ id: String(task.id), label: String(task.task_name), href: `/t/${task.id}` }))} />
        </CardContainer>
      );
    }
    if (key === "assigned-comments") {
      return (
        <CardContainer title="Assigned Comments" NumberIcons={3} height="280px">
          <Lines items={(assignedComments.data ?? []).map((row) => ({ id: String(row.id), label: String(row.body_text), href: `/t/${row.task_id}#comment-${row.id}` }))} />
        </CardContainer>
      );
    }
    if (key === "agenda") {
      return (
        <CardContainer title="Agenda" NumberIcons={3} height="280px">
          <div className="h-[220px] overflow-y-auto text-sm">
            <p className="px-4 pt-2 text-xs font-semibold text-cu-text-secondary">Today</p>
            {(work.data?.today ?? []).map((task) => <Link key={task.id} href={`/t/${task.id}`} className="block px-4 py-1">{task.taskName} · {task.dueDate ? task.dueDate.slice(0, 10) : "No due date"}</Link>)}
            <p className="px-4 pt-2 text-xs font-semibold text-cu-text-secondary">Upcoming</p>
            {(work.data?.upcoming ?? []).map((task) => <Link key={task.id} href={`/t/${task.id}`} className="block px-4 py-1">{task.taskName} · {task.dueDate ? task.dueDate.slice(0, 10) : "No due date"}</Link>)}
          </div>
        </CardContainer>
      );
    }
    return (
      <CardContainer title="Reminders" NumberIcons={3} height="280px">
        <div data-testid="reminders-card" className="h-[220px] overflow-y-auto">
          {(reminders.data ?? []).length === 0 ? (
            <p className="px-4 py-3 text-sm text-cu-text-muted">No reminders.</p>
          ) : (
            reminders.data?.filter((item) => !reminderIsHidden(item.snoozedUntil, new Date().toISOString())).map((item) => (
              <div key={item.id} data-testid="reminder-item" className="px-4 py-1.5 text-sm text-cu-text">
                <p>{item.completedAt ? "Done · " : ""}{item.title}</p>
                <p className="text-[11px] text-cu-text-muted">{item.remindAt ? item.remindAt.slice(0, 16).replace("T", " ") : ""}</p>
                <div className="flex flex-wrap gap-1 text-[11px]">
                  <button type="button" data-testid="reminder-complete" onClick={() => void updateReminder(item.id, { completedAt: new Date().toISOString() }).then(() => queryClient.invalidateQueries({ queryKey: ["reminders", workspaceId] }))}>Complete</button>
                  <button type="button" onClick={() => void updateReminder(item.id, { snoozedUntil: new Date(Date.now() + 86400000).toISOString() }).then(() => queryClient.invalidateQueries({ queryKey: ["reminders", workspaceId] }))}>Snooze</button>
                  <button type="button" onClick={() => void updateReminder(item.id, { remindAt: new Date(Date.now() + 2 * 86400000).toISOString() }).then(() => queryClient.invalidateQueries({ queryKey: ["reminders", workspaceId] }))}>Reschedule</button>
                  <button type="button" onClick={() => void deleteReminder(item.id).then(() => queryClient.invalidateQueries({ queryKey: ["reminders", workspaceId] }))}>Delete</button>
                </div>
              </div>
            ))
          )}
        </div>
      </CardContainer>
    );
  };

  return (
    <div className="mt-4 mb-4 grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
      {keys.map((key) => (
        <div key={key} className="min-w-0">
          <div className="mb-1 flex justify-end gap-1">
            <button type="button" className="text-[11px] text-cu-text-muted" onClick={() => void move(key, -1)} aria-label={`Move ${key} up`}>Up</button>
            <button type="button" className="text-[11px] text-cu-text-muted" onClick={() => void move(key, 1)} aria-label={`Move ${key} down`}>Down</button>
          </div>
          {card(key)}
        </div>
      ))}
    </div>
  );
}
