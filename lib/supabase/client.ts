import { createBrowserClient } from "@supabase/ssr";

/**
 * Browser Supabase client. Uses only public, user-scoped credentials.
 * RLS is enforced for every query made through this client.
 */
export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
    );
  }

  return createBrowserClient(url, key);
}

export type SupabaseBrowserClient = ReturnType<typeof createClient>;
