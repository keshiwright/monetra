"use server";

import type { JwtPayload, SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { isImplicitEmailType, isLinkAccessToken, isLinkCode, isLinkFlowId, isLinkRefreshToken } from "@/lib/supabase/email-link";
import { createRequestAuthClient, readServerAuthConfig } from "./config";
import { emailInput } from "./inputs";
import { isVerifiedEmailUser } from "./session";

function hasAuthMethod(claims: JwtPayload, ...allowed: string[]) {
  return claims.amr?.some((entry) => allowed.includes(typeof entry === "string" ? entry : entry.method));
}

function matchesImplicitMethod(claims: JwtPayload, type: "invite" | "recovery") {
  // GoTrue uses generic OTP for default implicit invites. Account provenance
  // is checked separately. Generic OTP cannot prove a recovery flow.
  return type === "invite" ? hasAuthMethod(claims, "invite", "otp") : hasAuthMethod(claims, "recovery");
}

async function establishEmailSession(verify: (client: SupabaseClient) => Promise<boolean>) {
  const config = readServerAuthConfig();
  if (!config) return false;
  const store = await cookies();
  const writes: Array<() => void> = [];
  const client = createRequestAuthClient(config, {
    getAll: () => store.getAll(),
    setAll(values) {
      for (const { name, value, options } of values) {
        writes.push(() => { store.set(name, value, options); });
      }
    },
  });

  if (!await verify(client)) return false;
  for (const write of writes) write();
  return true;
}

export async function completeRecoveryLink(code: unknown, flowId?: unknown) {
  if (!isLinkCode(code) || (flowId !== undefined && !isLinkFlowId(flowId))) return false;

  return establishEmailSession(async ({ auth }) => {
    const { data, error } = await auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
    if (error || !data.session || !isVerifiedEmailUser(data.user)) return false;
    const verified = await auth.getClaims(data.session.access_token);
    const claims = verified.data?.claims;
    return !verified.error && !!claims?.session_id && claims.sub === data.user.id &&
      !!hasAuthMethod(claims, "recovery");
  });
}

export async function completeImplicitEmailLink(accessToken: unknown, refreshToken: unknown, email: unknown, type: unknown) {
  const parsed = emailInput.safeParse({ email });
  if (!parsed.success || !isImplicitEmailType(type) ||
    !isLinkAccessToken(accessToken) || !isLinkRefreshToken(refreshToken)) return false;

  const config = readServerAuthConfig();
  if (!config) return false;
  const { auth } = createRequestAuthClient(config, { getAll: () => [], setAll: () => {} });
  const recipient = parsed.data.email.toLowerCase();
  const original = await auth.getClaims(accessToken);
  const claims = original.data?.claims;
  if (original.error || !claims?.session_id || claims.email?.toLowerCase() !== recipient ||
    !matchesImplicitMethod(claims, type)) return false;

  const { data, error } = await auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session || !isVerifiedEmailUser(data.user) ||
    data.user.id !== claims.sub || data.user.email?.toLowerCase() !== recipient ||
    (type === "invite" && !data.user.invited_at)) return false;

  // Bind the supplied token pair to the same verified Supabase session.
  const refreshed = await auth.getClaims(data.session.access_token);
  const refreshedClaims = refreshed.data?.claims;
  if (refreshed.error || refreshedClaims?.session_id !== claims.session_id ||
    refreshedClaims.sub !== claims.sub || !matchesImplicitMethod(refreshedClaims, type)) return false;

  const { access_token, refresh_token } = data.session;
  return establishEmailSession(async ({ auth: cookieAuth }) => {
    const { data, error } = await cookieAuth.setSession({ access_token, refresh_token });
    return !error && !!data.session && isVerifiedEmailUser(data.user);
  });
}
