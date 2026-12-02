import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { bootstrapCurrentUser } from "@/lib/supabase/auth";

function safeNext(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\]/.test(value)) {
    return null;
  }
  return value;
}

function errorRedirect(request: NextRequest, message: string) {
  const url = request.nextUrl.clone();
  url.pathname = "/auth/error";
  url.search = "";
  url.searchParams.set("message", message);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const errorDescription =
    request.nextUrl.searchParams.get("error_description") ??
    request.nextUrl.searchParams.get("error");
  if (errorDescription) {
    return errorRedirect(request, errorDescription);
  }

  const code = request.nextUrl.searchParams.get("code");
  const next = safeNext(request.nextUrl.searchParams.get("next"));

  if (!code) {
    return errorRedirect(request, "Missing authorization code.");
  }

  const supabase = await createClient();
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) {
    return errorRedirect(request, "Could not complete sign in.");
  }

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
    return errorRedirect(request, "Could not initialize your account.");
  }
}
