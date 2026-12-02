import HomeBoard from "./HomeBoard";
import { useUserProfile } from "@/hooks/useUserProfile";

export default function HomeContentV2() {
  const { userData, loading } = useUserProfile();
  const userName = userData?.signUpFullName || "";
  const firstName = userName.split(" ")[0] || "";

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto w-full min-w-0">
      <h1 className="px-1 sm:px-2 font-sans font-semibold text-xl sm:text-2xl text-cu-text">
        {loading ? (
          <span className="inline-block h-7 w-52 animate-pulse rounded-md bg-cu-hover align-middle" />
        ) : (
          `Good evening, ${firstName}`
        )}
      </h1>
      <HomeBoard />
    </div>
  );
}
