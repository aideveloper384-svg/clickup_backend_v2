import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { bootstrapCurrentUser } from "@/lib/supabase/auth";

export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  const nextParam = request.nextUrl.searchParams.get("next");
  const next =
    nextParam?.startsWith("/") && !nextParam.startsWith("//") && !/[\\]/.test(nextParam)
      ? nextParam
      : null;

  const failure = (message: string) => {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/error";
    url.search = "";
    url.searchParams.set("message", message);
    return NextResponse.redirect(url);
  };

  if (!tokenHash || !type) {
    return failure("Invalid confirmation link.");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: type as "email" | "signup" | "invite" | "recovery" | "email_change",
  });
  if (error) return failure("Could not confirm your email.");

  try {
    const bootstrap = await bootstrapCurrentUser(supabase);
    const workspaceId =
      (bootstrap.active_workspace?.id as string | undefined) ??
      (bootstrap.workspace?.id as string | undefined);
    const url = request.nextUrl.clone();
    url.pathname = next ?? (workspaceId ? `/${workspaceId}/home` : "/login");
    url.search = "";
    return NextResponse.redirect(url);
  } catch {
    return failure("Could not initialize your account.");
  }
}
