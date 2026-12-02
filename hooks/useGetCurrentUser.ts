"use client";

import useCurrentAuthUser from "./useCurrentAuthUser";

function useGetCurrentUser() {
  const { userId, loading } = useCurrentAuthUser();
  return { userId, loading };
}

export default useGetCurrentUser;
