import "server-only";

import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { parseHttpOrigin, parsePublicSupabaseConfig } from "@/lib/supabase/public-config";

export function readServerAuthConfig() {
  // Resolve these at request time so a build does not pin the server to one project.
  const env = process.env;
  return parsePublicSupabaseConfig(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

export function recoveryRedirectTo() {
  const origin = parseHttpOrigin(
    process.env.AUTH_APP_ORIGIN ?? (process.env.NODE_ENV === "development" ? "http://localhost:3000" : undefined),
  );
  return origin ? `${origin}/auth/callback` : undefined;
}

export function createRequestAuthClient(
  config: NonNullable<ReturnType<typeof readServerAuthConfig>>,
  cookies: CookieMethodsServer,
) {
  return createServerClient(config.url, config.key, {
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
    cookies,
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
  });
}
