import { getUserAssociation } from "@/app/server-actions/user2workspace/getUserAssociation";
import { useQuery } from "@tanstack/react-query";
import useCurrentAuthUser from "./useCurrentAuthUser";

function useUserAssociation() {
  const { userId, loading: isAuthLoading } = useCurrentAuthUser();

  const { data: userAssociation, isLoading } = useQuery({
    queryKey: ["userAssociation", userId],
    queryFn: () => getUserAssociation(userId ?? undefined),
    enabled: !!userId,
  });

  return { userAssociation, isLoading: isAuthLoading || isLoading };
}

export default useUserAssociation;
