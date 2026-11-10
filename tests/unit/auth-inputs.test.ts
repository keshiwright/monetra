import { describe, expect, it } from "vitest";
import { parsePublicSupabaseConfig } from "../../src/lib/supabase/public-config";
import { emailCodeInput, safePostAuthPath, updatePasswordInput } from "../../src/server/auth/inputs";

describe("post-authentication redirects", () => {
  it.each([
    undefined, ["//outside.example"], "https://outside.example", "//outside.example",
    "/\\outside.example", "/%2f%2foutside.example", "/%5coutside.example",
    "/app?next=//outside.example", "/app/../", " /", "/\r\nLocation: https://outside.example",
  ].map((destination) => ({ destination })))("uses the safe default for $destination", ({ destination }) => {
    expect(safePostAuthPath(destination)).toBe("/app");
  });

  it("allows only the two named destinations", () => {
    expect(safePostAuthPath("/")).toBe("/");
    expect(safePostAuthPath("/app")).toBe("/app");
  });
});

describe("auth form inputs", () => {
  it("accepts only invite and recovery codes", () => {
    const input = { email: "user@example.test", token: "123456" };
    expect(emailCodeInput.safeParse({ ...input, mode: "invite" }).success).toBe(true);
    expect(emailCodeInput.safeParse({ ...input, mode: "recovery" }).success).toBe(true);
    expect(emailCodeInput.safeParse({ ...input, mode: "signup" }).success).toBe(false);
    expect(emailCodeInput.safeParse({ ...input, mode: "recovery", token: "not-a-code" }).success).toBe(false);
  });

  it("rejects mismatched passwords", () => {
    expect(updatePasswordInput.safeParse({ password: "first", confirmation: "second" }).success).toBe(false);
  });
});

describe("public Supabase configuration", () => {
  it("accepts a publishable key and an HTTPS endpoint", () => {
    expect(parsePublicSupabaseConfig("https://fixture.example", "sb_publishable_fixture"))
      .toEqual({ url: "https://fixture.example", key: "sb_publishable_fixture" });
  });

  it("rejects secret and legacy JWT keys, and rejects cleartext remote endpoints", () => {
    expect(parsePublicSupabaseConfig("https://fixture.example", "sb_secret_fixture")).toBeNull();
    expect(parsePublicSupabaseConfig("https://fixture.example", "legacy.jwt.fixture")).toBeNull();
    expect(parsePublicSupabaseConfig("http://fixture.example", "sb_publishable_fixture")).toBeNull();
  });
});
