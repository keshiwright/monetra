import { z } from "zod";

// Mirrors the database rules for early feedback. The RPC functions enforce them.
export const MAX_AMOUNT_MINOR = 1_000_000_000_000_000;

export const id = z.uuid();
export const amountMinor = z.number().int().positive().max(MAX_AMOUNT_MINOR);
const effectiveAt = z.iso.datetime({ offset: true });
const description = z.string().trim().max(500).optional();

export const postTransactionInput = z.object({
  key: id,
  kind: z.enum(["INCOME", "EXPENSE"]),
  walletId: id,
  amountMinor,
  effectiveAt,
  description,
});

export const postTransferInput = z.object({
  key: id,
  fromWalletId: id,
  toWalletId: id,
  amountMinor,
  effectiveAt,
  description,
}).refine((input) => input.fromWalletId.toLowerCase() !== input.toWalletId.toLowerCase());

export const reverseTransactionInput = z.object({
  key: id,
  transactionId: id,
  reason: z.string().trim().min(1).max(500),
});
