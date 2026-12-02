"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { DndContext, DragEndEvent, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { TaskStatus } from "@/app/(dashboard)/[id]/home/types";
import { Task } from "@/app/server-actions/types";
import { persistTaskPlacement } from "@/lib/supabase/views";
import { STATUS_ORDER, groupTasks, GroupBy } from "@/lib/views/viewState";
import { useViewControls } from "./ViewControls";

function BoardCard({ task, onMove }: { task: Task; onMove: (task: Task, status: TaskStatus) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: task.id || task.taskName });
  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 20 }
    : undefined;
  return (
    <article
      ref={setNodeRef}
      style={style}
      data-testid="board-card"
      data-task-name={task.taskName}
      className={`rounded-lg border border-cu-border bg-cu-page p-2 shadow-sm ${isDragging ? "opacity-70" : ""}`}
    >
      <div className="cursor-grab text-sm font-medium text-cu-text" {...listeners} {...attributes}>
        {task.taskName}
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {STATUS_ORDER.filter((status) => status !== task.status).map((status) => (
          <button
            key={status}
            type="button"
            data-testid={`board-move-${status}`}
            className="rounded border border-cu-border px-1.5 py-0.5 text-[10px] text-cu-text-secondary"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => onMove(task, status as TaskStatus)}
          >
            Move to {status}
          </button>
        ))}
      </div>
    </article>
  );
}

function BoardColumn({ status, tasks, subgroup, wip, onMove }: { status: string; tasks: Task[]; subgroup: GroupBy; wip: number; onMove: (task: Task, status: TaskStatus) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `column:${status}` });
  return (
    <section
      ref={setNodeRef}
      data-testid={`board-column-${status}`}
      className={`min-w-[220px] flex-1 rounded-xl border bg-cu-surface p-2 ${isOver ? "border-cu-accent" : "border-cu-border"}`}
    >
      <header className="mb-2 flex items-center justify-between text-xs font-semibold text-cu-text-secondary">
        <span>{status}</span>
        <span>
          {tasks.length}
          {wip > 0 && tasks.length > wip ? <span data-testid="wip-warning" className="ml-1 text-red-600">Over WIP {wip}</span> : null}
        </span>
      </header>
      <div className="flex flex-col gap-2">
        {(subgroup === "none" ? [{ id: "all", label: "", tasks }] : groupTasks(tasks, subgroup)).map((section) => (
          <div key={section.id} data-testid="board-subgroup">
            {section.label ? <p className="text-[10px] uppercase text-cu-text-muted">{section.label}</p> : null}
            {section.tasks.map((task) => (
              <BoardCard key={task.id || task.taskName} task={task} onMove={onMove} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

export default function BoardView({ tasks }: { tasks: Task[] }) {
  const queryClient = useQueryClient();
  const controls = useViewControls();
  const [error, setError] = useState("");
  const [localTasks, setLocalTasks] = useState(tasks);
  useEffect(() => {
    if (!error) setLocalTasks(tasks);
  }, [error, tasks]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const columns = groupTasks(localTasks.length ? localTasks : tasks, "status");
  const subgroup = controls?.subgroup && controls.subgroup !== "status" ? controls.subgroup : "none";
  const selected = controls?.savedViews.find((view) => view.id === controls.selectedId);
  const wipMap = selected?.config.wip && typeof selected.config.wip === "object" ? (selected.config.wip as Record<string, number>) : {};

  const place = async (task: Task, status: TaskStatus, index: number) => {
    if (!task.id) return;
    setError("");
    const previous = localTasks.length ? localTasks : tasks;
    const column = previous.filter((item) => item.status === status && item.id !== task.id);
    const next = [...column];
    next.splice(index, 0, task);
    setLocalTasks(previous.map((item) => (item.id === task.id ? { ...item, status } : item)));
    try {
      await Promise.all(
        next.flatMap((item, position) =>
          item.id
            ? [persistTaskPlacement(item.id, {
                ...(item.id === task.id ? { status } : {}),
                position,
              })]
            : []
        )
      );
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
    } catch (caught) {
      setLocalTasks(previous);
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      setError(caught instanceof Error ? caught.message : "Could not save the board order.");
    }
  };

  const onDragEnd = (event: DragEndEvent) => {
    const overId = String(event.over?.id || "");
    if (!overId.startsWith("column:")) return;
    const status = overId.slice("column:".length) as TaskStatus;
    const task = tasks.find((item) => item.id === event.active.id);
    if (!task) return;
    const count = tasks.filter((item) => item.status === status && item.id !== task.id).length;
    void place(task, status, count);
  };

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div data-testid="board-view" className="flex min-w-0 gap-3 overflow-x-auto p-3">
        {columns.map((column) => (
          <BoardColumn
            key={column.id}
            status={column.label}
            tasks={column.tasks}
            subgroup={subgroup}
            wip={Number(wipMap[column.label] ?? 0)}
            onMove={(task, status) => {
              const count = tasks.filter((item) => item.status === status && item.id !== task.id).length;
              void place(task, status, count);
            }}
          />
        ))}
      </div>
      {error ? <p data-testid="board-error" className="px-3 pb-3 text-xs text-red-600" role="alert">{error}</p> : null}
    </DndContext>
  );
}
