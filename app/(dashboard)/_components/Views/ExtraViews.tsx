"use client";

import { useQuery } from "@tanstack/react-query";
import { Task } from "@/app/server-actions/types";
import { createClient } from "@/lib/supabase/client";
import { dateFromDayKey, dueDayKey, shiftDayKey, workloadCapacityScope } from "@/lib/views/viewState";
import { taskDue } from "@/lib/supabase/views";
import { useViewControls } from "./ViewControls";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { useCurrentAuthUser } from "@/hooks/useCurrentAuthUser";
import { requireCurrentUserId } from "@/lib/supabase/auth";

function readLocation(value: unknown): { coords: [number, number] | null; text: string } {
  if (value && typeof value === "object") {
    const row = value as Record<string, unknown>;
    const lat = Number(row.lat ?? row.latitude);
    const lng = Number(row.lng ?? row.lon ?? row.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { coords: [lat, lng], text: String(row.address ?? "") };
    return { coords: null, text: String(row.address ?? JSON.stringify(value)) };
  }
  const text = value == null ? "" : String(value);
  const match = text.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (match) return { coords: [Number(match[1]), Number(match[2])], text };
  return { coords: null, text };
}

function tilePoint(lat: number, lng: number, zoom: number) {
  const x = ((lng + 180) / 360) * 2 ** zoom;
  const latitude = Math.max(Math.min(lat, 85), -85);
  const y = (1 - Math.log(Math.tan((latitude * Math.PI) / 180) + 1 / Math.cos((latitude * Math.PI) / 180)) / Math.PI) / 2 * 2 ** zoom;
  return { x, y };
}

function MapView({ tasks }: { tasks: Task[] }) {
  const locations = useQuery({
    queryKey: ["locationFields", tasks.map((task) => task.id).join(",")],
    queryFn: async () => {
      const supabase = createClient();
      const { data: fields } = await supabase.from("custom_field_definitions").select("id").eq("field_type", "location");
      const ids = (fields ?? []).map((field) => String(field.id));
      if (ids.length === 0) return [];
      const { data } = await supabase.from("custom_field_values").select("task_id, value").in("field_id", ids);
      return data ?? [];
    },
  });
  const plotted = (locations.data ?? []).map((row) => {
    const task = tasks.find((item) => item.id === row.task_id);
    return { taskId: String(row.task_id), name: task?.taskName || "Task", ...readLocation(row.value) };
  });
  const markers = plotted.filter((item) => item.coords);
  const addresses = plotted.filter((item) => !item.coords);
  const zoom = 3;
  const center = markers[0]?.coords ?? [20, 0];
  const origin = tilePoint(center[0], center[1], zoom);
  const originX = Math.floor(origin.x);
  const originY = Math.floor(origin.y);
  return (
    <div data-testid="map-view" className="space-y-2 p-3 text-sm">
      <div data-testid="map-surface" className="relative h-64 overflow-hidden rounded border border-cu-border">
        {[-1, 0, 1].flatMap((row) => [-1, 0, 1].map((column) => (
          <img
            key={`${column}:${row}`}
            alt=""
            src={`https://tile.openstreetmap.org/${zoom}/${originX + column}/${originY + row}.png`}
            className="absolute h-64 w-64 max-w-none"
            style={{ left: (column + 1) * 256 - (origin.x - originX) * 256, top: (row + 1) * 256 - (origin.y - originY) * 256 }}
          />
        )))}
        {markers.map((marker) => {
          const point = tilePoint(marker.coords?.[0] ?? 0, marker.coords?.[1] ?? 0, zoom);
          return (
            <span
              key={marker.taskId}
              data-testid="map-marker"
              title={marker.name}
              className="absolute z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-red-600"
              style={{
                left: (1 + point.x - originX) * 256 - (origin.x - originX) * 256,
                top: (1 + point.y - originY) * 256 - (origin.y - originY) * 256,
              }}
            />
          );
        })}
      </div>
      {addresses.map((item) => (
        <p key={item.taskId} data-testid="map-address">{item.name} · {item.text || "Address"}</p>
      ))}
    </div>
  );
}

export default function ExtraViews({ view, tasks, listId }: { view: string; tasks: Task[]; listId: string }) {
  const activity = useQuery({
    queryKey: ["listActivity", listId],
    queryFn: async () => {
      const ids = tasks.map((task) => task.id).filter((id): id is string => Boolean(id));
      if (ids.length === 0) return [];
      const supabase = createClient();
      const { data, error } = await supabase
        .from("task_activity")
        .select("id, action, created_at, task_id")
        .in("task_id", ids)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    enabled: view === "activity" && Boolean(listId),
  });
  const controls = useViewControls();
  const selected = controls?.savedViews.find((item) => item.id === controls.selectedId) ?? controls?.savedViews[0];
  const embedUrl = String(selected?.config.embedUrl ?? "");
  const safeEmbed = embedUrl.startsWith("https://") ? embedUrl : "";
  const share = useQuery({
    queryKey: ["viewShare", selected?.id],
    queryFn: async () => {
      if (!selected) return null;
      const supabase = createClient();
      const { data } = await supabase.from("saved_views").select("share_token, share_revoked").eq("id", selected.id).maybeSingle();
      return data;
    },
    enabled: view === "embed" && Boolean(selected?.id),
  });
  const { workspaceId } = useGetCurrentWorkspace();
  const { userId } = useCurrentAuthUser();
  const capacityScope = workloadCapacityScope(workspaceId || "", userId || "");
  const capacity = useQuery({
    queryKey: ["dailyCapacity", capacityScope.workspaceId, capacityScope.userId],
    queryFn: async () => {
      const supabase = createClient();
      const { data } = await supabase
        .from("user_workspace_settings")
        .select("daily_capacity_minutes")
        .eq("workspace_id", capacityScope.workspaceId)
        .eq("user_id", capacityScope.userId)
        .maybeSingle();
      return Number(data?.daily_capacity_minutes ?? 480);
    },
    enabled: view === "workload" && Boolean(capacityScope.workspaceId && capacityScope.userId),
  });
  const everything = useQuery({
    queryKey: ["everythingTasks"],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("tasks").select("id, task_name, status, due_date").is("deleted_at", null).limit(80);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    enabled: view === "everything",
  });

  if (view === "timeline") {
    const origin = new Date().toISOString().slice(0, 10);
    const lanes = new Map<string, Task[]>();
    for (const task of tasks) {
      const key = task.assignees[0]?.signUpFullName || "Unassigned";
      lanes.set(key, [...(lanes.get(key) ?? []), task]);
    }
    return (
      <div data-testid="timeline-view" className="space-y-2 p-3">
        <div className="flex pl-28 text-[10px] text-cu-text-muted">
          {Array.from({ length: 14 }, (_, index) => shiftDayKey(origin, index)).map((day) => (
            <span key={day} className="w-10 shrink-0">{day.slice(8)}</span>
          ))}
        </div>
        {[...lanes.entries()].map(([lane, laneTasks]) => (
          <div key={lane} className="flex items-center rounded-lg border border-cu-border p-2">
            <p className="w-28 shrink-0 text-xs font-semibold text-cu-text-secondary">{lane}</p>
            <div className="relative h-8 min-w-[560px]">
              {laneTasks.map((task) => {
                const day = dueDayKey(taskDue(task)) ?? origin;
                const offset = Math.max(0, Math.round((dateFromDayKey(day).getTime() - dateFromDayKey(origin).getTime()) / 86400000));
                return (
                  <span key={task.id} className="absolute top-1 rounded bg-cu-accent-soft px-2 py-0.5 text-xs text-cu-accent-text" style={{ left: Math.min(offset, 13) * 40 }}>
                    {task.taskName}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (view === "workload") {
    const daily = capacity.data ?? 480;
    const totals = new Map<string, number>();
    for (const task of tasks) {
      const key = task.assignees[0]?.signUpFullName || "Unassigned";
      totals.set(key, (totals.get(key) ?? 0) + (task.timeEstimateMinutes ?? 0));
    }
    return (
      <div data-testid="workload-view" className="space-y-2 p-3">
        <label className="flex items-center gap-2 text-xs">Capacity
          <input
            data-testid="capacity-minutes"
            aria-label="Daily capacity minutes"
            type="number"
            min={0}
            max={1440}
            defaultValue={capacity.data ?? 480}
            className="h-7 w-20 rounded border border-cu-border px-1"
            onBlur={(event) => {
              const minutes = Number(event.target.value);
              if (!capacityScope.workspaceId) return;
              void requireCurrentUserId().then(async (currentUserId) => {
                const supabase = createClient();
                await supabase.from("user_workspace_settings").upsert({
                  workspace_id: capacityScope.workspaceId,
                  user_id: currentUserId,
                  daily_capacity_minutes: minutes,
                }, { onConflict: "workspace_id,user_id" });
              });
            }}
          />
        </label>
        {[...totals.entries()].map(([name, minutes]) => {
          const overloaded = minutes > daily;
          return (
            <div key={name} data-testid={overloaded ? "workload-overload" : "workload-row"}>
              <div className="flex justify-between text-xs text-cu-text">
                <span>{name}</span>
                <span>{minutes} / {daily} min{overloaded ? " overloaded" : ""}</span>
              </div>
              <div className="h-2 rounded bg-cu-hover">
                <div className={`h-2 rounded ${overloaded ? "bg-red-600" : "bg-cu-accent"}`} style={{ width: `${Math.min(100, (minutes / Math.max(daily, 1)) * 100)}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (view === "map") {
    return <MapView tasks={tasks} />;
  }

  if (view === "activity") {
    return (
      <ul data-testid="activity-view" className="space-y-1 p-3 text-xs text-cu-text">
        {(activity.data ?? []).map((row) => (
          <li key={String(row.id)}>{String(row.action)} · {String(row.created_at)}</li>
        ))}
      </ul>
    );
  }

  if (view === "everything") {
    return (
      <ul data-testid="everything-view" className="space-y-1 p-3 text-sm text-cu-text">
        {(everything.data ?? []).map((task) => (
          <li key={String(task.id)}>{String(task.task_name)} · {String(task.status)} · {task.due_date ? String(task.due_date).slice(0, 10) : "No due date"}</li>
        ))}
      </ul>
    );
  }

  const token = share.data?.share_token && !share.data.share_revoked ? String(share.data.share_token) : "";
  return (
    <div data-testid="embed-view" className="space-y-2 p-3">
      <p className="text-xs text-cu-text-muted">{safeEmbed || "Save an https embed URL on the view."}</p>
      {safeEmbed ? <iframe title="Embedded page" sandbox="" src={safeEmbed} className="h-64 w-full rounded border border-cu-border" /> : null}
      {token ? <iframe title="Shared view" sandbox="" src={`/share/${token}`} className="h-64 w-full rounded border border-cu-border" /> : null}
    </div>
  );
}
