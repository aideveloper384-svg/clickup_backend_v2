import { createNewSpace } from "@/lib/supabase/data";

/** Legacy "project" records are stored as spaces in Supabase Postgres. */
export const addProject = async (
  userId: string,
  workspaceId: string,
  projectName: string,
  isPrivate = false
) => {
  void userId;
  return createNewSpace(
    {
      name: projectName,
      isPrivate,
      desc: "",
      icon: { activeColor: "indigo-500", selectedIconName: "" },
    },
    workspaceId
  );
};
