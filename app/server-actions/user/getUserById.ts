import { getProfileById } from "@/lib/supabase/data";
import type { User } from "../types";

export const getUserById = async (userId: string): Promise<User | undefined> =>
  getProfileById(userId);
