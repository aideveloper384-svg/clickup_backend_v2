import { findTaskLocation } from "@/lib/supabase/data";

export const getTaskLocation = async (taskId: string) =>
  findTaskLocation(taskId);
