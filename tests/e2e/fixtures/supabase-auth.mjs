import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const users = new Map([
  ["member@example.test", { password: "fixture-password", confirmed: true }],
  ["invite@example.test", { code: "123456", confirmed: false }],
  ["pending@example.test", { confirmed: false }],
  ["recover@example.test", { password: "fixture-password", confirmed: true }],
]);
const accessTokens = new Map([["unconfirmed-fixture-token", "pending@example.test"]]);
const refreshTokens = new Map([["fixture-refresh", "member@example.test"]]);

function publicUser(email) {
  return {
    id: email,
    email,
    role: "authenticated",
    aud: "authenticated",
    is_anonymous: false,
    email_confirmed_at: users.get(email).confirmed ? "2026-01-01T00:00:00Z" : null,
  };
}

function session(email) {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const jwt = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: email, exp: expiresAt, jti: randomUUID() })}`;
  const signature = createHmac("sha256", "playwright-fixture-only").update(jwt).digest("base64url");
  const accessToken = `${jwt}.${signature}`;
  const refreshToken = randomUUID();
  accessTokens.set(accessToken, email);
  refreshTokens.set(refreshToken, email);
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
        return send(200, session(account));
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
    default:
      return reject("unexpected_request", 404);
  }
}).listen(3101, "127.0.0.1");
