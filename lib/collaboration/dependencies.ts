export type DependencyRelation =
  | "blocking"
  | "waiting_on"
  | "linked"
  | "linked_doc";

export type DependencyEdge = {
  sourceTaskId: string;
  targetTaskId: string | null;
  relationType: DependencyRelation;
};

export type DatedTask = {
  id: string;
  parentTaskId?: string | null;
  startMs: number | null;
  dueMs: number | null;
  status?: string | null;
};

const DONE = new Set(["completed", "done", "closed"]);

export function precedenceEdge(
  edge: DependencyEdge
): { from: string; to: string } | null {
  if (!edge.targetTaskId) return null;
  if (edge.relationType === "blocking") {
    return { from: edge.sourceTaskId, to: edge.targetTaskId };
  }
  if (edge.relationType === "waiting_on") {
    return { from: edge.targetTaskId, to: edge.sourceTaskId };
  }
  return null;
}

export function wouldCreateDependencyCycle(
  existing: DependencyEdge[],
  candidate: DependencyEdge
): boolean {
  const next = precedenceEdge(candidate);
  if (!next) return false;
  if (next.from === next.to) return true;

  const graph = new Map<string, string[]>();
  for (const edge of existing) {
    const prec = precedenceEdge(edge);
    if (!prec) continue;
    const list = graph.get(prec.from) ?? [];
    list.push(prec.to);
    graph.set(prec.from, list);
  }

  const stack = [next.to];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const node = stack.pop() as string;
    if (node === next.from) return true;
    if (seen.has(node)) continue;
    seen.add(node);
    for (const child of graph.get(node) ?? []) stack.push(child);
  }
  return false;
}

export function dependencyWarnings(
  task: DatedTask,
  tasksById: Map<string, DatedTask>,
  edges: DependencyEdge[]
): string[] {
  const warnings = new Set<string>();
  const taskDone = DONE.has(String(task.status ?? ""));
  for (const edge of edges) {
    const prec = precedenceEdge(edge);
    if (!prec) continue;
    if (prec.to === task.id && taskDone) {
      const blocker = tasksById.get(prec.from);
      if (blocker && !DONE.has(String(blocker.status ?? ""))) {
        warnings.add("Waiting on an incomplete task");
      }
    }
    if (prec.from === task.id && !taskDone) {
      const follower = tasksById.get(prec.to);
      if (follower && DONE.has(String(follower.status ?? ""))) {
        warnings.add("A task blocked by this one is already complete");
      }
    }
  }
  return [...warnings];
}

export function remapParentSubtaskDates(
  tasks: DatedTask[],
  changedId: string
): DatedTask[] {
  const byId = new Map(tasks.map((task) => [task.id, { ...task }]));
  const changed = byId.get(changedId);
  if (!changed) return [];
  const updates: DatedTask[] = [];

  if (changed.dueMs != null) {
    for (const task of byId.values()) {
      if (task.parentTaskId !== changed.id || task.dueMs == null) continue;
      if (task.dueMs > changed.dueMs) {
        const next = { ...task, dueMs: changed.dueMs };
        if (next.startMs != null && next.startMs > next.dueMs) next.startMs = next.dueMs;
        byId.set(next.id, next);
        updates.push(next);
      }
    }
  }

  if (changed.parentTaskId && changed.dueMs != null) {
    const parent = byId.get(changed.parentTaskId);
    if (parent && (parent.dueMs == null || parent.dueMs < changed.dueMs)) {
      const next = { ...parent, dueMs: changed.dueMs };
      byId.set(next.id, next);
      updates.push(next);
    }
  }

  return updates;
}

export function shiftDependentDates(
  edges: DependencyEdge[],
  tasks: DatedTask[],
  blockerId: string,
  deltaMs: number
): DatedTask[] {
  if (!deltaMs) return [];
  const waiting = new Set<string>();
  for (const edge of edges) {
    const prec = precedenceEdge(edge);
    if (prec && prec.from === blockerId) waiting.add(prec.to);
  }
  return tasks
    .filter((task) => waiting.has(task.id))
    .map((task) => ({
      ...task,
      startMs: task.startMs == null ? null : task.startMs + deltaMs,
      dueMs: task.dueMs == null ? null : task.dueMs + deltaMs,
    }));
}
