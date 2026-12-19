import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

// Idempotent: creates the users row, personal space, and OWNER membership on
// first login. The database derives the identity from the session token.
export async function ensurePersonalSpace(client: SupabaseClient) {
  const { data, error } = await client.rpc("ensure_personal_space");
  if (error || typeof data !== "string") {
    console.error("ensure_personal_space failed", { code: error?.code ?? "no_data" });
    return false;
  }
  return true;
}
