import { updateUser } from "@/app/server-actions/user/updateUser";
import { useMutation } from "@tanstack/react-query";
import { Timestamp } from "@/lib/timestamp";

const isBenignAuthError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  return /auth session missing|not authenticated|jwt/i.test(message);
};

export const useUsersUpdateUser = () => {
  return useMutation({
    mutationFn: async ({
      userId,
      userLastActive,
      userFullName,
    }: {
      userId: string;
      userLastActive?: Timestamp;
      userFullName?: string;
    }) => {
      return await updateUser(userId, userLastActive, userFullName);
    },
    onSuccess: () => {},
    onError: (error) => {
      // A last-active touch can race with sign-out. The session is already
      // gone at that point, so there is nothing to update and no UI error.
      if (!isBenignAuthError(error)) {
        console.error("Error when updating the user data: ", error);
      }
    },
  });
};
