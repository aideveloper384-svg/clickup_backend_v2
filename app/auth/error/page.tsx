import Link from "next/link";
import AuthLayout from "@/app/(auth)/_components/AuthLayout";
import { RedirectTo } from "@/app/(auth)/types/types";

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>;
}) {
  const params = await searchParams;
  const message =
    params.message ?? "Authentication could not be completed.";

  return (
    <AuthLayout redirectTo={RedirectTo.login}>
      <div className="flex w-full flex-col items-center gap-4 text-center">
        <h1 className="text-2xl font-bold text-gray-700">Sign-in problem</h1>
        <p className="text-sm text-red-600">{message}</p>
        <Link href="/login" className="text-sm font-semibold text-indigo-600 underline">
          Return to log in
        </Link>
      </div>
    </AuthLayout>
  );
}
