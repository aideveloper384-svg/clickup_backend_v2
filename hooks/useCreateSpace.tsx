import { useMutation, useQueryClient } from "@tanstack/react-query";

import { createSpace } from "@/app/server-actions/space/createSpace";
import { useUsersGetUserById } from "./useUsersGetUserById";
import { useWorkspaceFormContext } from "@/context/FormProviders/WorkspaceFormProvider";
import useCurrentAuthUser from "./useCurrentAuthUser";

export const useCreateSpace = () => {
  const queryClient = useQueryClient();
  const { userId } = useCurrentAuthUser();
  const { formData } = useWorkspaceFormContext();

  const { data: userData } = useUsersGetUserById(userId ?? "");
  const workspaceId = userData?.activeWorkspace;

  return useMutation({
    mutationFn: async () => {
      if (!workspaceId) throw new Error("Workspace is undefined");
      await createSpace(formData, workspaceId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["spaces"] });
    },
    onError: (error: unknown) => {
      console.error("Error creating space:", error);
    },
  });
};
