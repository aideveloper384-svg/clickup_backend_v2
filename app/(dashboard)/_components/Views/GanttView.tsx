"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Task } from "@/app/server-actions/types";
import { listViewDependencies, patchSavedView, persistTaskPlacement, setTaskBaseline, taskDue, taskStart } from "@/lib/supabase/views";
import { criticalPath, dateFromDayKey, dragWeekdayRange, dueDayKey, shiftDayKey, slackDays } from "@/lib/views/viewState";
import { useViewControls } from "./ViewControls";

const DAY = 36;

function barRange(task: Task, origin: string) {
  const due = dueDayKey(taskDue(task)) ?? dueDayKey(taskStart(task)) ?? origin;
  const start = dueDayKey(taskStart(task)) ?? due;
  const left = Math.round((dateFromDayKey(start).getTime() - dateFromDayKey(origin).getTime()) / 86400000);
  const span = Math.max(1, Math.round((dateFromDayKey(due).getTime() - dateFromDayKey(start).getTime()) / 86400000) + 1);
  return { start, due, left: Math.max(0, left), span };
}

export default function GanttView({ tasks }: { tasks: Task[] }) {
  const queryClient = useQueryClient();
  const controls = useViewControls();
  const selected = controls?.savedViews.find((view) => view.id === controls.selectedId);
  const [scale, setScale] = useState<"day" | "week" | "month" | "quarter">("day");
  useEffect(() => {
    const zoom = selected?.config.ganttZoom;
    if (zoom === "day" || zoom === "week" || zoom === "month" || zoom === "quarter") setScale(zoom);
  }, [selected?.id, selected?.config.ganttZoom]);
  const chooseScale = (next: "day" | "week" | "month" | "quarter") => {
    setScale(next);
    if (selected) void patchSavedView(selected.id, { config: { ...selected.config, ganttZoom: next } });
  };
  const [error, setError] = useState("");
  const ids = tasks.map((task) => task.id).filter((id): id is string => Boolean(id));
  const dependencies = useQuery({
    queryKey: ["viewDependencies", ids.join(",")],
    queryFn: () => listViewDependencies(ids),
    enabled: ids.length > 0,
  });
  const origin = useMemo(() => {
    const keys = tasks.flatMap((task) => [dueDayKey(taskDue(task)), dueDayKey(taskStart(task))]).filter((key): key is string => Boolean(key));
    const today = new Date().toISOString().slice(0, 10);
    return keys.sort()[0] ?? today;
  }, [tasks]);
  const width = scale === "day" ? DAY : scale === "week" ? DAY / 2 : scale === "month" ? 12 : 6;
  const dayCount = 28;

  const moveBar = async (task: Task, days: number) => {
    if (!task.id || days === 0) return;
    const range = barRange(task, origin);
    const next = dragWeekdayRange(range.start, range.due, days);
    setError("");
    try {
      await persistTaskPlacement(task.id, {
        startDate: dateFromDayKey(next.start),
        dueDate: dateFromDayKey(next.due),
      });
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not move the bar.");
    }
  };

  const arrows = (dependencies.data ?? []).flatMap((edge) => {
    if (!edge.targetTaskId || edge.relationType === "linked" || edge.relationType === "linked_doc") return [];
    const source = tasks.find((task) => task.id === edge.sourceTaskId);
    const target = tasks.find((task) => task.id === edge.targetTaskId);
    if (!source || !target) return [];
    const from = barRange(source, origin);
    const to = barRange(target, origin);
    const sourceIndex = tasks.indexOf(source);
    const targetIndex = tasks.indexOf(target);
    return [{
      id: edge.id,
      x1: (from.left + from.span) * width,
      y1: sourceIndex * 36 + 18,
      x2: to.left * width,
      y2: targetIndex * 36 + 18,
    }];
  });

  const critical = new Set(criticalPath(
    (dependencies.data ?? []).filter((edge) => edge.targetTaskId && edge.relationType === "blocking").map((edge) => ({ source: edge.sourceTaskId, target: edge.targetTaskId || "" })),
    Object.fromEntries(tasks.filter((task) => task.id).map((task) => [task.id as string, 1]))
  ));
  useEffect(() => {
    if (dependencies.error) setError("Could not load dependency arrows.");
  }, [dependencies.error]);

  return (
    <div data-testid="gantt-view" className="p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button type="button" className={`h-8 rounded-md px-2 text-xs ${scale === "day" ? "bg-cu-accent text-white" : "border border-cu-border"}`} onClick={() => chooseScale("day")}>Days</button>
        <button type="button" className={`h-8 rounded-md px-2 text-xs ${scale === "week" ? "bg-cu-accent text-white" : "border border-cu-border"}`} onClick={() => chooseScale("week")}>Weeks</button>
        <button type="button" className={`h-8 rounded-md px-2 text-xs ${scale === "month" ? "bg-cu-accent text-white" : "border border-cu-border"}`} onClick={() => chooseScale("month")}>Months</button>
        <button type="button" className={`h-8 rounded-md px-2 text-xs ${scale === "quarter" ? "bg-cu-accent text-white" : "border border-cu-border"}`} onClick={() => chooseScale("quarter")}>Quarters</button>
      </div>
      <div className="relative min-w-0 overflow-x-auto">
        <svg className="pointer-events-none absolute left-40 top-0" width={dayCount * width} height={Math.max(tasks.length, 1) * 36} aria-hidden="true">
          {arrows.map((arrow) => (
            <line key={arrow.id} data-testid="gantt-arrow" x1={arrow.x1} y1={arrow.y1} x2={arrow.x2} y2={arrow.y2} stroke="currentColor" className="text-cu-accent" strokeWidth="1.5" />
          ))}
        </svg>
        <div className="flex flex-col">
          {tasks.map((task) => {
            const range = barRange(task, origin);
            return (
              <div key={task.id} className="flex h-9 items-center">
                <div className="w-40 shrink-0 truncate pr-2 text-xs text-cu-text">{task.taskName}</div>
                <div className="relative h-9" style={{ width: dayCount * width }}>
                  {Array.from({ length: dayCount }, (_, index) => shiftDayKey(origin, index)).map((day, index) => {
                    const weekday = dateFromDayKey(day).getUTCDay();
                    if (weekday !== 0 && weekday !== 6) return null;
                    return <span key={day} data-testid="gantt-weekend" className="absolute bottom-0 top-0 bg-cu-hover" style={{ left: index * width, width }} />;
                  })}
                  {task.baselineStart && task.baselineDue ? (
                    <span
                      data-testid="gantt-baseline"
                      className="absolute top-6 h-1.5 rounded bg-cu-text-muted"
                      style={{
                        left: Math.max(0, Math.round((dateFromDayKey(dueDayKey(task.baselineStart) || origin).getTime() - dateFromDayKey(origin).getTime()) / 86400000)) * width,
                        width: Math.max(8, (Math.round((dateFromDayKey(dueDayKey(task.baselineDue) || origin).getTime() - dateFromDayKey(dueDayKey(task.baselineStart) || origin).getTime()) / 86400000) + 1) * width),
                      }}
                    />
                  ) : null}
                  <button
                    type="button"
                    className="absolute right-0 top-0 z-10 text-[10px] text-cu-text-muted"
                    onClick={() => {
                      if (!task.id) return;
                      void setTaskBaseline(task.id, taskStart(task), taskDue(task)).then(() => queryClient.invalidateQueries({ queryKey: ["tasks"] }));
                    }}
                  >
                    Baseline
                  </button>
                  <button
                    type="button"
                    data-testid="gantt-bar"
                    data-task-name={task.taskName}
                    className={`absolute top-1.5 h-6 rounded text-[10px] text-white ${critical.has(task.id || "") ? "bg-red-600" : "bg-cu-accent"}`}
                    style={{ left: range.left * width, width: Math.max(range.span * width - 4, 16) }}
                    onPointerDown={(event) => {
                      const startX = event.clientX;
                      const target = event.currentTarget;
                      target.setPointerCapture(event.pointerId);
                      const finish = (end: PointerEvent) => {
                        target.releasePointerCapture(event.pointerId);
                        const days = Math.round((end.clientX - startX) / width);
                        void moveBar(task, days);
                      };
                      target.onpointerup = finish;
                    }}
                  >
                    {range.start.slice(5)}
                    {(() => {
                      const incoming = (dependencies.data ?? []).find((edge) => edge.targetTaskId === task.id);
                      const predecessor = tasks.find((item) => item.id === incoming?.sourceTaskId);
                      const predecessorDue = predecessor ? dueDayKey(taskDue(predecessor)) : null;
                      const start = dueDayKey(taskStart(task));
                      if (!predecessorDue || !start) return null;
                      return <span className="ml-1">slack {slackDays(predecessorDue, start)}d</span>;
                    })()}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {error ? <p className="mt-2 text-xs text-red-600" role="alert">{error}</p> : null}
    </div>
  );
}
