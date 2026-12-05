import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 *
 * Reads and writes the auth session through Next.js cookies. Every query
 * made with this client runs with the end user's session, so Row Level
 * Security policies apply automatically.
 */
export async function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      "Missing Supabase environment variables: NEXT_PUBLIC_SUPABASE_URL and/or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.local and fill in your values.",
    );
  }

  const cookieStore = await cookies();

  return createServerClient(url, publishableKey, {
    // Harden session cookies: `Secure` (prod/https), `SameSite=Lax`, `Path=/`.
    // We do NOT set `httpOnly`: `@supabase/ssr` `createBrowserClient` reads
    // and refreshes session tokens in JS for Supabase Realtime. Full
    // `httpOnly` requires moving auth fully server-side.
    cookieOptions: {
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component where cookies are read-only.
          // Session refresh is handled by src/proxy.ts, so this is safe to ignore.
        }
      },
    },
  });
}
