import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATH_PREFIXES = [
  "/auth/",
  "/login",
  "/signup",
  "/api/",
  "/_next/",
  "/favicon.ico",
  "/img/",
  "/icons/",
  "/public/",
];

const WORKSPACE_ROUTE =
  /^\/[^/]+\/(dashboards|docs|goals|home|inbox|pulse|timesheets|whiteboards|setting|testowy-route|l|o)(\/|$)/i;
const TASK_ROUTE = /^\/t(\/|$)/i;
const LEGACY_PROTECTED_ROUTE = /^\/(home|settings?|lists?|tasks?)(\/|$)/i;

function isPublicPath(pathname: string) {
  return (
    pathname === "/" ||
    pathname === "/auth/callback" ||
    pathname === "/auth/confirm" ||
    PUBLIC_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );
}

function isProtectedPath(pathname: string) {
  return (
    WORKSPACE_ROUTE.test(pathname) ||
    TASK_ROUTE.test(pathname) ||
    LEGACY_PROTECTED_ROUTE.test(pathname)
  );
}

function safeNextDestination(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  if (/[\\]/.test(value)) return null;
  return value;
}

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    // Preflight/debug deployments may not have Supabase configured. Do not
    // expose the missing-configuration condition as an application failure on
    // public routes; protected routes still redirect to login.
    if (isProtectedPath(request.nextUrl.pathname)) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  // getUser validates the token with Supabase Auth and refreshes it when needed.
  let { data, error } = await supabase.auth.getUser();
  if (
    !data.user &&
    error &&
    (error.name === "AuthRetryableFetchError" ||
      (typeof error.status === "number" && error.status >= 500))
  ) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    const retried = await supabase.auth.getUser();
    data = retried.data;
    error = retried.error;
  }
  const user = data.user;

  if (isPublicPath(request.nextUrl.pathname)) {
    return supabaseResponse;
  }

  if (isProtectedPath(request.nextUrl.pathname) && !user) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.search = "";
    const next = safeNextDestination(
      `${request.nextUrl.pathname}${request.nextUrl.search}`
    );
    if (next) redirectUrl.searchParams.set("next", next);
    return NextResponse.redirect(redirectUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except Next.js internals and static files.
     * Public routes are filtered inside the middleware so that session
     * refresh cookies are still written on every relevant request.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf)$).*)",
  ],
};
