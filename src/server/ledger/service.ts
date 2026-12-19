import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { postTransactionInput, postTransferInput, reverseTransactionInput } from "./inputs";
import { callLedger, invalidInput } from "./rpc";

// The caller supplies one key per user action and reuses it when retrying.

export async function postTransaction(client: SupabaseClient, input: unknown) {
  const parsed = postTransactionInput.safeParse(input);
  if (!parsed.success) return invalidInput;
  const { key, kind, walletId, amountMinor, effectiveAt, description } = parsed.data;
  return callLedger(client, "post_transaction", {
    p_key: key,
    p_kind: kind,
    p_wallet_id: walletId,
    p_amount_minor: amountMinor,
    p_effective_at: effectiveAt,
    p_description: description ?? null,
  });
}

export async function postTransfer(client: SupabaseClient, input: unknown) {
  const parsed = postTransferInput.safeParse(input);
  if (!parsed.success) return invalidInput;
  const { key, fromWalletId, toWalletId, amountMinor, effectiveAt, description } = parsed.data;
  return callLedger(client, "post_transfer", {
    p_key: key,
    p_from_wallet_id: fromWalletId,
    p_to_wallet_id: toWalletId,
    p_amount_minor: amountMinor,
    p_effective_at: effectiveAt,
    p_description: description ?? null,
  });
}

export async function reverseTransaction(client: SupabaseClient, input: unknown) {
  const parsed = reverseTransactionInput.safeParse(input);
  if (!parsed.success) return invalidInput;
  const { key, transactionId, reason } = parsed.data;
  return callLedger(client, "reverse_transaction", {
    p_key: key,
    p_transaction_id: transactionId,
    p_reason: reason,
  });
}
