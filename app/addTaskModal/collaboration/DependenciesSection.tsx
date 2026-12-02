"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { findTaskLocation } from "@/lib/supabase/data";
import {
  dependencyWarnings,
  wouldCreateDependencyCycle,
  type DependencyRelation,
} from "@/lib/collaboration/dependencies";
import { updateTaskExtendedFields } from "@/lib/supabase/taskLifecycle";
import { useTaskById } from "@/hooks/useTaskById";
import {
  createDependency,
  deleteDependency,
  listDependencies,
  listTaskSummaries,
} from "@/lib/supabase/collaboration";

function canonicalStatus(status: string | null | undefined) {
  const value = String(status ?? "").toLowerCase().replace(/\s+/g, "_");
  if (value === "completed" || value === "done" || value === "closed") return "completed";
  return value;
}

const RELATIONS: { id: DependencyRelation; label: string }[] = [
  { id: "blocking", label: "Blocking" },
  { id: "waiting_on", label: "Waiting On" },
  { id: "linked", label: "Linked Tasks" },
  { id: "linked_doc", label: "Linked Docs" },
];

export default function DependenciesSection() {
  const params = useParams();
  const taskId = String(params.taskId ?? "");
  const queryClient = useQueryClient();
  const { data: task } = useTaskById(taskId);
  const [relation, setRelation] = useState<DependencyRelation>("blocking");
  const [targetId, setTargetId] = useState("");
  const [docRef, setDocRef] = useState("");
  const [error, setError] = useState("");
  const [docNotice, setDocNotice] = useState("");

  const locationQuery = useQuery({
    queryKey: ["taskLocation", taskId],
    queryFn: () => findTaskLocation(taskId),
    enabled: Boolean(taskId),
  });
  const listId = locationQuery.data?.listId ?? "";
  const workspaceId = locationQuery.data?.workspaceId ?? "";
  const { data: dependencies = [] } = useQuery({
    queryKey: ["taskDependencies", taskId],
    queryFn: () => listDependencies(taskId),
    enabled: Boolean(taskId),
  });
  const { data: tasks = [] } = useQuery({
    queryKey: ["taskSummaries", listId],
    queryFn: () => listTaskSummaries(listId),
    enabled: Boolean(listId),
  });

  const byId = new Map(
    tasks.map((item) => [
      item.id,
      {
        id: item.id,
        parentTaskId: item.parentTaskId,
        startMs: item.startDate ? Date.parse(item.startDate) : null,
        dueMs: item.dueDate ? Date.parse(item.dueDate) : null,
        status: canonicalStatus(item.status),
      },
    ])
  );
  const current = {
    ...(byId.get(taskId) ?? {
      id: taskId,
      startMs: task?.startDate ? task.startDate.getTime() : null,
      dueMs: task?.dueDate ? task.dueDate.getTime() : null,
      status: "todo",
    }),
    status: canonicalStatus(task?.status ?? byId.get(taskId)?.status),
  };
  const warnings = dependencyWarnings(current, byId, dependencies.map((item) => ({
    sourceTaskId: item.sourceTaskId,
    targetTaskId: item.targetTaskId,
    relationType: item.relationType,
  })));

  const add = async () => {
    setError("");
    setDocNotice("");
    try {
      if (relation === "linked_doc") {
        if (!docRef.trim()) throw new Error("Name the linked doc.");
        await createDependency({
          workspaceId,
          sourceTaskId: taskId,
          relationType: "linked_doc",
          docRef: docRef.trim(),
        });
        setDocRef("");
      } else {
        if (!targetId || targetId === taskId) throw new Error("Choose another task.");
        const candidate = {
          sourceTaskId: taskId,
          targetTaskId: targetId,
          relationType: relation,
        };
        if (wouldCreateDependencyCycle(dependencies, candidate)) {
          throw new Error("Circular task dependency");
        }
        await createDependency({ workspaceId, ...candidate });
        setTargetId("");
      }
      await queryClient.invalidateQueries({ queryKey: ["taskDependencies", taskId] });
      await queryClient.invalidateQueries({ queryKey: ["taskActivity", taskId] });
      await queryClient.invalidateQueries({ queryKey: ["taskSummaries", listId] });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not add the dependency.");
    }
  };

  const dueValue = task?.dueDate ? task.dueDate.toISOString().slice(0, 16) : "";

  return (
    <section className="mb-8" aria-labelledby="dependencies-heading">
      <h2 id="dependencies-heading" className="mb-2 text-base font-semibold text-gray-900">Dependencies</h2>
      <p className="mb-2 text-xs text-gray-500">
        Blocking and waiting-on links reject cycles. Moving a blocker due date remaps waiting tasks, and parent or subtask due dates stay in range.
      </p>
      <div className="mb-3 flex flex-wrap gap-2">
        <label className="text-xs text-gray-600">
          Due
          <input
            aria-label="Task due date"
            type="datetime-local"
            className="ml-1 h-9 rounded-md border border-gray-200 px-2 text-sm"
            defaultValue={dueValue}
            key={dueValue}
            onBlur={(event) => {
              if (!taskId) return;
              const next = event.target.value ? new Date(event.target.value) : null;
              void updateTaskExtendedFields(taskId, { dueDate: next }).then(() => {
                void queryClient.invalidateQueries({ queryKey: ["task", taskId] });
                void queryClient.invalidateQueries({ queryKey: ["taskSummaries", listId] });
              });
            }}
          />
        </label>
      </div>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <select
          aria-label="Dependency type"
          data-testid="dependency-type"
          className="h-9 rounded-md border border-gray-200 bg-white px-2 text-sm"
          value={relation}
          onChange={(event) => setRelation(event.target.value as DependencyRelation)}
        >
          {RELATIONS.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
        {relation === "linked_doc" ? (
          <input
            aria-label="Linked doc"
            className="h-9 min-w-0 flex-1 rounded-md border border-gray-200 px-2 text-sm"
            placeholder="Doc title"
            value={docRef}
            onChange={(event) => setDocRef(event.target.value)}
          />
        ) : (
          <select
            aria-label="Dependency target"
            data-testid="dependency-target"
            className="h-9 min-w-0 flex-1 rounded-md border border-gray-200 bg-white px-2 text-sm"
            value={targetId}
            onChange={(event) => setTargetId(event.target.value)}
          >
            <option value="">Choose a task</option>
            {tasks.filter((item) => item.id !== taskId).map((item) => (
              <option key={item.id} value={item.id}>{item.taskName}</option>
            ))}
          </select>
        )}
        <button type="button" data-testid="dependency-add" disabled={!workspaceId} className="h-9 rounded-md bg-gray-900 px-3 text-xs font-semibold text-white disabled:opacity-50" onClick={() => void add()}>
          Add dependency
        </button>
      </div>
      {error ? <p data-testid="dependency-error" className="mb-2 text-xs text-red-600" role="alert">{error}</p> : null}
      {warnings.map((warning) => (
        <p key={warning} data-testid="dependency-warning" className="mb-2 text-xs text-amber-700" role="status">{warning}</p>
      ))}
      <ul className="space-y-2">
        {dependencies.map((item) => {
          const otherId = item.sourceTaskId === taskId ? item.targetTaskId : item.sourceTaskId;
          const other = otherId ? tasks.find((taskItem) => taskItem.id === otherId) : null;
          const label = RELATIONS.find((entry) => entry.id === item.relationType)?.label ?? item.relationType;
          return (
            <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-md border border-gray-200 px-2 py-1.5 text-sm">
              <span className="text-xs font-medium text-gray-500">{label}</span>
              {item.relationType === "linked_doc" ? (
                <Link href={workspaceId ? `/${workspaceId}/docs?doc=${encodeURIComponent(item.docRef || "")}` : "/"} className="text-indigo-700">
                  {item.docRef || "Doc"}
                </Link>
              ) : (
                <span>{other?.taskName || otherId}</span>
              )}
              {other?.dueDate ? <span className="text-xs text-gray-500">Due {other.dueDate.slice(0, 16).replace("T", " ")}</span> : null}
              <button type="button" className="ml-auto text-xs text-red-600" onClick={() => void deleteDependency(item.id).then(() => queryClient.invalidateQueries({ queryKey: ["taskDependencies", taskId] }))}>
                Remove
              </button>
            </li>
          );
        })}
      </ul>
      {docNotice ? <p className="mt-2 text-xs text-gray-600" role="status">{docNotice}</p> : null}
    </section>
  );
}
