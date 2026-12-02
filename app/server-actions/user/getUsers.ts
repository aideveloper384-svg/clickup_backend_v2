import { getUsersForActiveWorkspace } from "@/lib/supabase/data";
import type { User } from "../types";

export const getUsers = async (): Promise<User[]> => getUsersForActiveWorkspace();
