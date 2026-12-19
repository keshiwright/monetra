import { createHash, createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const users = new Map([
  ["member@example.test", { password: "fixture-password", confirmed: true }],
  ["invite@example.test", { code: "123456", confirmed: false }],
  ["link-invite@example.test", { confirmed: false, invited: true }],
  ["link-other@example.test", { confirmed: false, invited: true }],
  ["pending@example.test", { confirmed: false }],
  ["recover@example.test", { password: "fixture-password", confirmed: true }],
  ["no-space@example.test", { password: "fixture-password", confirmed: true }],
]);
const provisioned = new Map();
const accessTokens = new Map([["unconfirmed-fixture-token", "pending@example.test"]]);
const refreshTokens = new Map([["fixture-refresh", { email: "member@example.test" }]]);
const inviteLinks = new Map([
  ["invite-fixture-link", "link-invite@example.test"],
  ["other-fixture-link", "link-other@example.test"],
  ["pair-one", "link-other@example.test"],
  ["pair-two", "link-other@example.test"],
  ["invite-relabel", "link-other@example.test"],
]);
const recoveryCodes = new Map();
let recoveryLink;
const siteURL = "http://127.0.0.1:3100";

function publicUser(email) {
  return {
    id: email,
    email,
    role: "authenticated",
    aud: "authenticated",
    is_anonymous: false,
    email_confirmed_at: users.get(email).confirmed ? "2026-01-01T00:00:00Z" : null,
    ...(users.get(email).invited ? { invited_at: "2025-12-31T00:00:00Z" } : {}),
  };
}

function session(email, method = "password", sessionId = randomUUID()) {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const jwt = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({
    sub: email, email, exp: expiresAt, session_id: sessionId, amr: [{ method }], jti: randomUUID(),
  })}`;
  const signature = createHmac("sha256", "playwright-fixture-only").update(jwt).digest("base64url");
  const accessToken = `${jwt}.${signature}`;
  const refreshToken = randomUUID();
  accessTokens.set(accessToken, email);
  refreshTokens.set(refreshToken, { email, method, sessionId });
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    user: publicUser(email),
  };
}

createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1:3101");
  const send = (status, body) => {
    response.writeHead(status, {
      "Content-Type": "application/json",
      "X-Supabase-Api-Version": "2024-01-01",
    });
    response.end(JSON.stringify(body));
  };
  const reject = (code, status = 400) => send(status, { code, message: "Provider fixture error" });
  if (url.pathname === "/health") return send(200, {});
  if (url.pathname === "/test/provisioned") {
    return send(200, { calls: provisioned.get(url.searchParams.get("email")) ?? 0 });
  }
  if (request.method === "GET" && url.pathname === "/auth/v1/verify") {
    let location = `${siteURL}/#error=access_denied&error_code=otp_expired`;
    const linkToken = url.searchParams.get("token");
    if (url.searchParams.get("type") === "invite" && inviteLinks.has(linkToken)) {
      const email = inviteLinks.get(linkToken);
      inviteLinks.delete(linkToken);
      users.get(email).confirmed = true;
      const { access_token, refresh_token } = session(email, "otp");
      location = `${siteURL}/#${new URLSearchParams({ access_token, refresh_token, type: "invite" })}`;
    } else if (url.searchParams.get("type") === "magiclink" && linkToken === "uninvited-otp") {
      const { access_token, refresh_token } = session("member@example.test", "otp");
      location = `${siteURL}/#${new URLSearchParams({ access_token, refresh_token, type: "magiclink" })}`;
    } else if (url.searchParams.get("type") === "recovery" &&
      ["recovery-fixture-link", "recovery-site-fixture-link", "wrong-flow-fixture-link", "generic-otp-fixture-link"]
        .includes(linkToken) && recoveryLink) {
      const code = randomUUID();
      recoveryCodes.set(code, {
        ...recoveryLink,
        method: linkToken === "wrong-flow-fixture-link" ? "oauth" :
          linkToken === "generic-otp-fixture-link" ? "otp" : "recovery",
      });
      const callback = new URL(linkToken === "recovery-site-fixture-link" ? siteURL : recoveryLink.redirect);
      callback.searchParams.set("code", code);
      location = callback.href;
      recoveryLink = undefined;
    }
    response.writeHead(303, { Location: location }).end();
    return;
  }
  if (request.headers.apikey !== "sb_publishable_playwright_fixture") {
    return reject("bad_jwt", 401);
  }

  let payload = "";
  for await (const chunk of request) payload += chunk;
  const body = payload ? JSON.parse(payload) : {};
  const token = request.headers.authorization?.replace(/^Bearer /i, "");
  const email = accessTokens.get(token);

  switch (`${request.method} ${url.pathname}`) {
    case "POST /auth/v1/token": {
      if (url.searchParams.get("grant_type") === "refresh_token") {
        const account = refreshTokens.get(body.refresh_token);
        if (!account) return reject("refresh_token_not_found");
        refreshTokens.delete(body.refresh_token);
        return send(200, session(account.email, account.method, account.sessionId));
      }
      if (url.searchParams.get("grant_type") === "pkce") {
        const recovery = recoveryCodes.get(body.auth_code);
        const challenge = createHash("sha256").update(body.code_verifier).digest("base64url");
        if (!recovery || recovery.challenge !== challenge) return reject("flow_state_not_found");
        recoveryCodes.delete(body.auth_code);
        return send(200, session("recover@example.test", recovery.method));
      }
      if (url.searchParams.get("grant_type") !== "password") return reject("unexpected_grant");
      const account = users.get(body.email);
      if (!account?.password || account.password !== body.password) return reject("invalid_credentials");
      if (!account.confirmed) return reject("email_not_confirmed");
      return send(200, session(body.email));
    }
    case "POST /auth/v1/recover":
      if (body.email !== "recover@example.test") return reject("user_not_found");
      users.get(body.email).code = "654321";
      recoveryLink = {
        challenge: body.code_challenge,
        redirect: url.searchParams.get("redirect_to") ?? siteURL,
      };
      return send(200, {});
    case "POST /auth/v1/verify": {
      const account = users.get(body.email);
      const expected = body.email === "invite@example.test" ? "invite" : "recovery";
      if (!account?.code || account.code !== body.token || body.type !== expected) {
        return reject("otp_expired");
      }
      delete account.code;
      account.confirmed = true;
      return send(200, session(body.email));
    }
    case "GET /auth/v1/user":
      return email ? send(200, publicUser(email)) : reject("bad_jwt", 401);
    case "PUT /auth/v1/user":
      if (!email) return reject("bad_jwt", 401);
      if (body.password.length < 8) return reject("weak_password", 422);
      users.get(email).password = body.password;
      return send(200, publicUser(email));
    case "POST /auth/v1/logout":
      if (!email) return reject("session_not_found", 401);
      accessTokens.delete(token);
      response.writeHead(204).end();
      return;
    case "POST /rest/v1/rpc/ensure_personal_space":
      if (!email) return reject("42501", 401);
      provisioned.set(email, (provisioned.get(email) ?? 0) + 1);
      if (email === "no-space@example.test") return reject("XX000", 500);
      return send(200, "00000000-0000-0000-0000-000000000001");
    default:
      return reject("unexpected_request", 404);
  }
}).listen(3101, "127.0.0.1");
