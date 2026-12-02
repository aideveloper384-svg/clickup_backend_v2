import { createClient } from "./client";

export type BootstrapResult = {
  profile: Record<string, unknown>;
  memberships: Array<Record<string, unknown>>;
  active_workspace: Record<string, unknown> | null;
  workspace: Record<string, unknown> | null;
  space: Record<string, unknown> | null;
  list: Record<string, unknown> | null;
};

export function friendlyErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return "Something went wrong. Please try again.";
}

export async function getCurrentUser() {
  const supabase = createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) throw new Error(friendlyErrorMessage(error));
  return data.user;
}

export async function getCurrentUserId(): Promise<string | null> {
  const user = await getCurrentUser();
  return user?.id ?? null;
}

export async function requireCurrentUserId(): Promise<string> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("You must be signed in to continue.");
  return userId;
}

type RpcClient = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
};

/**
 * Calls the narrowly scoped SECURITY DEFINER bootstrap RPC. Identity is
 * derived inside Postgres from auth.uid(); no user id is passed from browser.
 * Pass a server client when calling from a Route Handler or Server Component.
 */
export async function bootstrapCurrentUser(
  client?: RpcClient
): Promise<BootstrapResult> {
  const supabase = client ?? createClient();
  const { data, error } = await supabase.rpc("bootstrap_current_user");
  if (error) throw new Error(friendlyErrorMessage(error));
  if (!data) throw new Error("User initialization did not return a profile.");
  return data as BootstrapResult;
}
