import "server-only";

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createRequestAuthClient, readServerAuthConfig } from "./config";

export async function createServerAuthClient({ writeCookies }: { writeCookies: boolean }) {
  const config = readServerAuthConfig();
  if (!config) return null;
  const store = await cookies();

  return createRequestAuthClient(config, {
    getAll: () => store.getAll(),
    setAll(values) {
      if (writeCookies) {
        for (const { name, value, options } of values) store.set(name, value, options);
      }
    },
  });
}

export function isVerifiedEmailUser(user: User | null): user is User {
  return Boolean(user?.id && user.email && user.email_confirmed_at && !user.is_anonymous);
}

export async function getVerifiedUser(client: SupabaseClient) {
  const { data, error } = await client.auth.getUser();
  return !error && isVerifiedEmailUser(data.user) ? data.user : null;
}

export async function requireVerifiedUser(redirectTo: "/login" | "/forgot-password" = "/login") {
  const client = await createServerAuthClient({ writeCookies: false });
  const user = client && await getVerifiedUser(client);
  if (!user) redirect(redirectTo);
  return user;
}
