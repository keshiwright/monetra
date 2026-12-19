import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { callLedger, invalidInput } from "../ledger/rpc";
import { archiveWalletInput, createWalletInput } from "./inputs";

export async function createWallet(client: SupabaseClient, input: unknown) {
  const parsed = createWalletInput.safeParse(input);
  if (!parsed.success) return invalidInput;
  const { key, name, openingMinor, openingAt } = parsed.data;
  return callLedger(client, "create_wallet", {
    p_key: key,
    p_name: name,
    p_opening_minor: openingMinor,
    p_opening_at: openingAt ?? null,
  });
}

export async function archiveWallet(client: SupabaseClient, input: unknown) {
  const parsed = archiveWalletInput.safeParse(input);
  if (!parsed.success) return invalidInput;
  return callLedger(client, "archive_wallet", { p_wallet_id: parsed.data.walletId });
}
