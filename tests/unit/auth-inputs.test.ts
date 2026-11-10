import { describe, expect, it } from "vitest";
import { readEmailLink } from "../../src/lib/supabase/email-link";
import { parseHttpOrigin, parsePublicSupabaseConfig } from "../../src/lib/supabase/public-config";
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

describe("default email redirects", () => {
  it("accepts a PKCE query code and discards untrusted destinations", () => {
    expect(readEmailLink("?code=fixture-code&next=//outside.example", "")).toEqual({
      kind: "code", code: "fixture-code",
    });
  });

  it("preserves the documented PKCE flow identifier", () => {
    expect(readEmailLink("?code=fixture-code&sb_flow_id=flow-1234", "")).toEqual({
      kind: "code", code: "fixture-code", flowId: "flow-1234",
    });
  });

  it.each(["invite", "recovery"])("accepts the %s token pair only in the fragment", (type) => {
    expect(readEmailLink("", `#type=${type}&access_token=one.two.three&refresh_token=fixture`)).toEqual({
      kind: "tokens", type, accessToken: "one.two.three", refreshToken: "fixture",
    });
  });

  it.each([
    ["?code=one&code=two", ""],
    ["?code=%2F%2Foutside.example", ""],
    ["?code=fixture&sb_flow_id=", ""],
    ["?code=fixture&sb_flow_id=flow-1234&sb_flow_id=flow-5678", ""],
    ["?token_hash=fixture&type=invite", ""],
    ["?code=fixture", "#provider_token=fixture"],
    ["", "#code=fixture"],
    ["?access_token=one.two.three&refresh_token=fixture&type=invite", ""],
    ["?code=fixture", "#access_token=one.two.three&refresh_token=fixture&type=invite"],
    ["", "#access_token=one.two.three&refresh_token=fixture&type=signup"],
    ["", "#access_token=one.two.three&type=invite"],
    ["", "#access_token=one.two.three&refresh_token=fixture&type=invite&type=recovery"],
    ["?error=access_denied&code=fixture", ""],
    ["", "#error=access_denied&error_code=otp_expired"],
  ])("rejects ambiguous, unsupported, or failed redirects", (query, hash) => {
    expect(readEmailLink(query, hash)).toEqual({ kind: "invalid" });
  });

  it("ignores ordinary page URLs and anchors", () => {
    expect(readEmailLink("?next=/app", "#overview")).toEqual({ kind: "none" });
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

  it("accepts only a bare HTTPS or loopback HTTP origin for link configuration", () => {
    expect(parseHttpOrigin("https://monetra-rose.vercel.app")).toBe("https://monetra-rose.vercel.app");
    expect(parseHttpOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(parseHttpOrigin("https://fixture.example/path")).toBeNull();
    expect(parseHttpOrigin("https://user@fixture.example")).toBeNull();
    expect(parseHttpOrigin("http://fixture.example")).toBeNull();
  });
});
