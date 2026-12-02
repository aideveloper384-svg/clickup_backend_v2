"use client";

import { useMemo, useState, type PointerEvent as ReactPointerEvent } from "react";
import { addDays } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { Task } from "@/app/server-actions/types";
import { persistTaskPlacement, taskDue } from "@/lib/supabase/views";
import { agendaOccurrenceDays, dateAtLocalHour, dateFromDayKey, dueDayKey, localDayKey, localHour, shiftDayKey } from "@/lib/views/viewState";
import { createClient } from "@/lib/supabase/client";
import { useData } from "@/context/DataProvider/DataProvider";
import { requireCurrentUserId } from "@/lib/supabase/auth";

function monthGrid(anchorKey: string) {
  const [year, month] = anchorKey.split("-").map(Number);
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const firstDate = dateFromDayKey(first);
  const lead = firstDate.getUTCDay();
  const start = shiftDayKey(first, -lead);
  return Array.from({ length: 42 }, (_, index) => shiftDayKey(start, index));
}

function agendaDays(task: Task) {
  const start = dueDayKey(taskDue(task));
  if (!start) return [];
  return agendaOccurrenceDays(start, String(task.recurrenceRule || ""), new Date().toISOString().slice(0, 10));
}

function spanDays(task: Task) {
  const due = dueDayKey(taskDue(task));
  const start = dueDayKey(task.startDate instanceof Date ? task.startDate : null);
  if (!due) return [];
  if (!start || start >= due) return [due];
  const days: string[] = [];
  let cursor = start;
  for (let index = 0; index < 40 && cursor <= due; index += 1) {
    days.push(cursor);
    cursor = shiftDayKey(cursor, 1);
  }
  return days;
}

async function createOnDay(listId: string, day: string, queryClient: ReturnType<typeof useQueryClient>) {
  if (!listId) return;
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  await supabase.from("tasks").insert({
    list_id: listId,
    creator_id: userId,
    task_name: `Task ${day}`,
    status: "todo",
    due_date: dateFromDayKey(day).toISOString(),
  });
  await queryClient.invalidateQueries({ queryKey: ["tasks"] });
}

function weekGrid(anchorKey: string) {
  const date = dateFromDayKey(anchorKey);
  const start = shiftDayKey(anchorKey, -date.getUTCDay());
  return Array.from({ length: 7 }, (_, index) => shiftDayKey(start, index));
}

export default function CalendarView({ tasks }: { tasks: Task[] }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"month" | "week" | "day" | "agenda">("month");
  const [anchor, setAnchor] = useState(() => localDayKey(new Date()));
  const [selectedId, setSelectedId] = useState<string>("");
  const [error, setError] = useState("");
  const days = mode === "month" ? monthGrid(anchor) : mode === "week" ? weekGrid(anchor) : [anchor];
  const byDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const task of tasks) {
      for (const key of spanDays(task)) {
        map.set(key, [...(map.get(key) ?? []), task]);
      }
    }
    return map;
  }, [tasks]);
  const { listId } = useData();
  const unscheduled = tasks.filter((task) => !dueDayKey(taskDue(task)));
  const overdue = tasks.filter((task) => {
    const day = dueDayKey(taskDue(task));
    return Boolean(day && day < new Date().toISOString().slice(0, 10) && task.status !== "Completed");
  });

  const resizeEdge = (task: Task, edge: "start" | "due", event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!task.id) return;
    const originX = event.clientX;
    const original = edge === "start" ? dueDayKey(task.startDate instanceof Date ? task.startDate : null) : dueDayKey(taskDue(task));
    const finish = (end: PointerEvent) => {
      if (!original) return;
      const days = Math.round((end.clientX - originX) / 36);
      if (days === 0) return;
      const next = dateFromDayKey(shiftDayKey(original, days));
      void persistTaskPlacement(task.id || "", edge === "start" ? { startDate: next } : { dueDate: next })
        .then(() => queryClient.invalidateQueries({ queryKey: ["tasks"] }))
        .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not resize the task."));
    };
    window.addEventListener("pointerup", finish, { once: true });
  };

  const rescheduleAtHour = async (task: Task, dayKey: string, hour: number) => {
    if (!task.id) return;
    setError("");
    try {
      const due = dateAtLocalHour(dayKey, hour);
      await persistTaskPlacement(task.id, { dueDate: due });
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not reschedule the task.");
    }
  };

  const reschedule = async (task: Task, dayKey: string) => {
    if (!task.id) return;
    setError("");
    try {
      const due = dateFromDayKey(dayKey);
      const start = task.startDate instanceof Date ? addDays(task.startDate, 0) : null;
      await persistTaskPlacement(task.id, { dueDate: due, ...(start ? {} : { startDate: due }) });
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not reschedule the task.");
    }
  };

  return (
    <div data-testid="calendar-view" className="p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button type="button" data-testid="calendar-mode-month" className={`h-8 rounded-md px-2 text-xs ${mode === "month" ? "bg-cu-accent text-white" : "border border-cu-border"}`} onClick={() => setMode("month")}>Month</button>
        <button type="button" data-testid="calendar-mode-week" className={`h-8 rounded-md px-2 text-xs ${mode === "week" ? "bg-cu-accent text-white" : "border border-cu-border"}`} onClick={() => setMode("week")}>Week</button>
        <button type="button" data-testid="calendar-mode-day" className={`h-8 rounded-md px-2 text-xs ${mode === "day" ? "bg-cu-accent text-white" : "border border-cu-border"}`} onClick={() => setMode("day")}>Day</button>
        <button type="button" data-testid="calendar-mode-agenda" className={`h-8 rounded-md px-2 text-xs ${mode === "agenda" ? "bg-cu-accent text-white" : "border border-cu-border"}`} onClick={() => setMode("agenda")}>Agenda</button>
        <button type="button" className="h-8 rounded-md border border-cu-border px-2 text-xs" onClick={() => setAnchor(shiftDayKey(anchor, mode === "month" ? -30 : -7))}>Previous</button>
        <button type="button" className="h-8 rounded-md border border-cu-border px-2 text-xs" onClick={() => setAnchor(shiftDayKey(anchor, mode === "month" ? 30 : 7))}>Next</button>
        <span className="text-xs text-cu-text-secondary">{anchor.slice(0, 7)}</span>
      </div>
      {mode === "day" ? (
        <div data-testid="calendar-day-scale" className="rounded-md border border-cu-border">
          <div className="flex items-center justify-between px-2 py-1 text-xs">
            <span>{anchor}</span>
            <button type="button" data-testid="calendar-create" onClick={() => void createOnDay(listId, anchor, queryClient)}>Create</button>
          </div>
          {Array.from({ length: 24 }, (_, hour) => (
            <div
              key={hour}
              className="flex min-h-8 border-t border-cu-border"
              data-testid={`calendar-hour-${hour}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                const taskId = event.dataTransfer.getData("text/plain");
                const task = tasks.find((item) => item.id === taskId);
                if (task) void rescheduleAtHour(task, anchor, hour);
              }}
            >
              <span className="w-14 px-2 text-[10px] text-cu-text-muted">{String(hour).padStart(2, "0")}:00</span>
              <div className="flex flex-1 flex-wrap gap-1 py-1">
                {tasks.filter((task) => {
                  const due = taskDue(task);
                  return Boolean(due && localDayKey(due) === anchor && localHour(due) === hour);
                }).map((task) => (
                  <span key={task.id} draggable onDragStart={(event) => event.dataTransfer.setData("text/plain", task.id || "")} data-testid="calendar-chip" className="rounded bg-cu-accent-soft px-1 text-[11px] text-cu-accent-text">
                    {task.taskName}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {mode === "agenda" ? (
        <div data-testid="calendar-agenda" className="space-y-2 text-sm">
          {Array.from(new Set(tasks.flatMap((task) => agendaDays(task)))).sort().map((day) => (
            <section key={day}>
              <h3 className="text-xs font-semibold text-cu-text-secondary">{day}</h3>
              {tasks.filter((task) => agendaDays(task).includes(day)).map((task) => (
                <p key={`${task.id}-${day}`}>{task.taskName}</p>
              ))}
            </section>
          ))}
        </div>
      ) : null}
      <div className={`grid gap-1 ${mode === "month" ? "grid-cols-7" : "grid-cols-1 sm:grid-cols-7"} ${mode === "agenda" || mode === "day" ? "hidden" : ""}`}>
        {days.map((day) => (
          <div
            key={day}
            data-testid={`calendar-day-${day}`}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              const taskId = event.dataTransfer.getData("text/plain");
              const task = tasks.find((item) => item.id === taskId);
              if (task) void reschedule(task, day);
            }}
            onClick={() => {
              if ((byDay.get(day) ?? []).length === 0) void createOnDay(listId, day, queryClient);
            }}
            className="min-h-16 rounded-md border border-cu-border bg-cu-page p-1 text-left"
          >
            <span className="flex items-center justify-between text-[10px] text-cu-text-muted">
              {day.slice(8)}
              <button type="button" data-testid="calendar-create" onClick={(event) => { event.stopPropagation(); void createOnDay(listId, day, queryClient); }}>Create</button>
            </span>
            <div className="mt-1 flex flex-col gap-1">
              {(byDay.get(day) ?? []).map((task) => (
                  <span
                  key={task.id}
                  draggable
                  onDragStart={(event) => event.dataTransfer.setData("text/plain", task.id || "")}
                  data-testid="calendar-chip"
                  data-task-name={task.taskName}
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelectedId(task.id || "");
                  }}
                  className={`truncate rounded px-1 text-[11px] ${selectedId === task.id ? "bg-cu-accent text-white" : "bg-cu-accent-soft text-cu-accent-text"}`}
                >
                  {dueDayKey(task.startDate instanceof Date ? task.startDate : null) === day ? (
                    <button type="button" data-testid="calendar-edge-start" className="mr-1" onPointerDown={(event) => { event.stopPropagation(); resizeEdge(task, "start", event); }}>Start</button>
                  ) : null}
                  {task.taskName}
                  {dueDayKey(taskDue(task)) === day ? (
                    <button type="button" data-testid="calendar-edge-due" className="ml-1" onPointerDown={(event) => { event.stopPropagation(); resizeEdge(task, "due", event); }}>Due</button>
                  ) : null}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div data-testid="calendar-overdue" className="mt-3 rounded-lg border border-cu-border p-2">
        <p className="text-xs font-semibold text-cu-text-secondary">Overdue</p>
        {overdue.map((task) => <p key={task.id} className="text-sm">{task.taskName}</p>)}
      </div>
      <div data-testid="calendar-unscheduled" className="mt-3 rounded-lg border border-dashed border-cu-border p-2">
        <p className="text-xs font-semibold text-cu-text-secondary">Unscheduled</p>
        <div className="mt-1 flex flex-wrap gap-1">
          {unscheduled.map((task) => (
            <button
              key={task.id}
              type="button"
              draggable
              onDragStart={(event) => event.dataTransfer.setData("text/plain", task.id || "")}
              data-testid="calendar-chip"
              data-task-name={task.taskName}
              onClick={() => setSelectedId(task.id || "")}
              className={`rounded px-2 py-0.5 text-xs ${selectedId === task.id ? "bg-cu-accent text-white" : "bg-cu-surface text-cu-text"}`}
            >
              {task.taskName}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-cu-text-muted">Select a task, then choose a day. The due date is stored at 12:00 UTC.</p>
      </div>
      {error ? <p className="mt-2 text-xs text-red-600" role="alert">{error}</p> : null}
    </div>
  );
}
