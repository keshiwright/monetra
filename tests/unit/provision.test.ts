import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ensurePersonalSpace } from "../../src/server/spaces/provision";

vi.mock("server-only", () => ({}));

function clientReturning(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(result);
  return { rpc, client: { rpc } as unknown as SupabaseClient };
}

describe("personal space provisioning", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("calls the RPC without any client-supplied identity", async () => {
    const { client, rpc } = clientReturning({ data: "space-id", error: null });
    expect(await ensurePersonalSpace(client)).toBe(true);
    expect(rpc.mock.calls).toEqual([["ensure_personal_space"]]);
  });

  it("fails closed and logs only the error code", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = clientReturning({ data: null, error: { code: "42501", message: "private detail" } });
    expect(await ensurePersonalSpace(client)).toBe(false);
    expect(log).toHaveBeenCalledWith("ensure_personal_space failed", { code: "42501" });
  });

  it("treats a missing space id as a failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = clientReturning({ data: null, error: null });
    expect(await ensurePersonalSpace(client)).toBe(false);
  });
});
