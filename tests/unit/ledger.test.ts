import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { postTransaction, postTransfer, reverseTransaction } from "../../src/server/ledger/service";
import { archiveWallet, createWallet } from "../../src/server/wallets/service";

vi.mock("server-only", () => ({}));

const key = "a1b2c3d4-0000-4000-8000-000000000001";
const walletA = "a1b2c3d4-0000-4000-8000-00000000000a";
const walletB = "a1b2c3d4-0000-4000-8000-00000000000b";
const expense = {
  key, kind: "EXPENSE", walletId: walletA, amountMinor: 50_000, effectiveAt: "2026-01-01T00:00:00Z",
};

function clientReturning(data: unknown, error: unknown = null) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  return { rpc, client: { rpc } as unknown as SupabaseClient };
}

describe("ledger services", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("passes whole rupiah through unchanged and sends no user identity", async () => {
    const { client, rpc } = clientReturning("tx-id");
    expect(await postTransaction(client, { ...expense, ownerUserId: walletB }))
      .toEqual({ ok: true, id: "tx-id" });
    expect(rpc).toHaveBeenCalledWith("post_transaction", {
      p_key: key, p_kind: "EXPENSE", p_wallet_id: walletA, p_amount_minor: 50_000,
      p_effective_at: "2026-01-01T00:00:00Z", p_description: null,
    });
  });

  it.each([0, -1, 1.5, Number.NaN, 1_000_000_000_000_001, "50000"])(
    "rejects amount %s without calling the database",
    async (amountMinor) => {
      const { client, rpc } = clientReturning("tx-id");
      expect(await postTransaction(client, { ...expense, amountMinor }))
        .toEqual({ ok: false, error: "invalid_input" });
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it("rejects direct OPENING, same-wallet transfers, and blank reasons", async () => {
    const { client, rpc } = clientReturning("tx-id");
    await postTransaction(client, { ...expense, kind: "OPENING" });
    await postTransfer(client, {
      key, fromWalletId: walletA, toWalletId: walletA.toUpperCase(), amountMinor: 1,
      effectiveAt: expense.effectiveAt,
    });
    await reverseTransaction(client, { key, transactionId: walletA, reason: "  " });
    await archiveWallet(client, { walletId: "not-a-uuid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("allows a zero opening balance but not a negative one", async () => {
    const { client, rpc } = clientReturning("wallet-id");
    await createWallet(client, { key, name: " Cash " });
    expect(rpc).toHaveBeenCalledWith("create_wallet", {
      p_key: key, p_name: "Cash", p_opening_minor: 0, p_opening_at: null,
    });
    expect(await createWallet(client, { key, name: "Cash", openingMinor: -1 }))
      .toEqual({ ok: false, error: "invalid_input" });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["42501", "forbidden"], ["UB001", "not_found"], ["UB002", "invalid_input"],
    ["UB003", "idempotency_conflict"], ["UB004", "wallet_archived"], ["UB005", "cannot_reverse"],
  ])("maps database code %s", async (code, error) => {
    const { client } = clientReturning(null, { code });
    expect(await postTransaction(client, expense)).toEqual({ ok: false, error });
  });

  it("logs only the code for an unexpected failure", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = clientReturning(null, { code: "XX000", message: "private detail" });
    expect(await postTransaction(client, expense)).toEqual({ ok: false, error: "failed" });
    expect(log).toHaveBeenCalledWith("post_transaction failed", { code: "XX000" });
  });
});
