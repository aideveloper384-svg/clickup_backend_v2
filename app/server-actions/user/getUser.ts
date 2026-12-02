import { getUsersForActiveWorkspace } from "@/lib/supabase/data";
import type { User } from "../types";

export const getUser = async (): Promise<User[]> => getUsersForActiveWorkspace();
