"use client";

import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { customValuesByTask } from "@/lib/views/viewState";

export function useCustomValues(taskIds: string[]) {
  const key = taskIds.slice().sort().join(",");
  return useQuery({
    queryKey: ["customValues", key],
    queryFn: async () => {
      if (taskIds.length === 0) return {} as Record<string, Record<string, string>>;
      const supabase = createClient();
      const { data, error } = await supabase.from("custom_field_values").select("task_id, field_id, value").in("task_id", taskIds);
      if (error) throw new Error(error.message);
      return customValuesByTask((data ?? []) as { task_id: string; field_id: string; value: unknown }[]);
    },
    enabled: taskIds.length > 0,
  });
}
