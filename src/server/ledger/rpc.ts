import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

const errors = {
  "42501": "forbidden",
  UB001: "not_found",
  UB002: "invalid_input",
  UB003: "idempotency_conflict",
  UB004: "wallet_archived",
  UB005: "cannot_reverse",
} as const;

export type LedgerError = (typeof errors)[keyof typeof errors] | "failed";
export type LedgerResult = { ok: true; id: string } | { ok: false; error: LedgerError };

export const invalidInput: LedgerResult = { ok: false, error: "invalid_input" };

export async function callLedger(
  client: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
): Promise<LedgerResult> {
  const { data, error } = await client.rpc(name, args);
  if (!error && typeof data === "string") return { ok: true, id: data };

  const code = error?.code ?? "no_data";
  if (Object.hasOwn(errors, code)) return { ok: false, error: errors[code as keyof typeof errors] };
  // Arguments and provider messages can hold private financial data.
  console.error(`${name} failed`, { code });
  return { ok: false, error: "failed" };
}
