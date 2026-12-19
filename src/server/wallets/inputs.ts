import { z } from "zod";
import { id, MAX_AMOUNT_MINOR } from "../ledger/inputs";

export const createWalletInput = z.object({
  key: id,
  name: z.string().trim().min(1).max(100),
  openingMinor: z.number().int().min(0).max(MAX_AMOUNT_MINOR).default(0),
  openingAt: z.iso.datetime({ offset: true }).optional(),
});

export const archiveWalletInput = z.object({ walletId: id });
