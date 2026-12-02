import { getSpaces } from "@/lib/supabase/data";

/** Legacy "project" records are stored as spaces in Supabase Postgres. */
export const getProjects = async (_userId: string, workspaceId: string) => {
  const spaces = await getSpaces(workspaceId);
  return spaces.map((space) => ({
    id: space.id,
    name: space.name,
    createdAt: space.createdAt,
    desc: space.desc ?? "",
    isPrivate: space.isPrivate,
    tasks: [],
  }));
};
