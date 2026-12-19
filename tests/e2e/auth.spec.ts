import { expect, test, type Page } from "@playwright/test";

async function enterCredentials(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function enterCode(page: Page, email: string, code: string) {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Email code").fill(code);
  await page.getByRole("button", { name: "Verify code" }).click();
}

const providerURL = "http://127.0.0.1:3101";

async function requestReset(page: Page, email: string) {
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "If this address is eligible, you’ll receive an email with a reset link.",
  );
}

function expectInvalidEmailLink(page: Page) {
  return expect(page.getByRole("main").getByRole("alert")).toHaveText(/invalid, expired, or already used/);
}

function sessionCookie(expiresAt: number, refreshToken: string, accessToken = "forged-access-token") {
  const stored = {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_at: expiresAt,
    user: { id: "forged", email: "member@example.test", email_confirmed_at: "2026-01-01" },
  };
  return `base64-${Buffer.from(JSON.stringify(stored)).toString("base64url")}`;
}

test("protected routes deny anonymous, forged, and unconfirmed sessions", async ({ page, context, baseURL }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/update-password");
  await expect(page).toHaveURL(/\/forgot-password$/);

  await context.addCookies([{
    name: "sb-127-auth-token",
    value: sessionCookie(Math.floor(Date.now() / 1000) + 3600, "forged-refresh-token"),
    url: baseURL!,
  }]);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Private beta" })).toHaveCount(0);

  await context.addCookies([{
    name: "sb-127-auth-token",
    value: sessionCookie(Math.floor(Date.now() / 1000) + 3600, "unused", "unconfirmed-fixture-token"),
    url: baseURL!,
  }]);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
});

test("an expired session refreshes and writes a hardened cookie", async ({ page, context, baseURL }) => {
  await context.addCookies([{
    name: "sb-127-auth-token",
    value: sessionCookie(1, "fixture-refresh"),
    url: baseURL!,
  }]);
  const response = await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Private beta" })).toBeVisible();
  expect(response?.headers()["cache-control"]).toContain("no-store");
  const cookie = (await context.cookies()).find(({ name }) => name === "sb-127-auth-token");
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  expect(cookie?.value).not.toBe(sessionCookie(1, "fixture-refresh"));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Private beta" })).toBeVisible();
});

test("failed login is generic and successful login ignores an external redirect", async ({ page }) => {
  await page.goto("/login?next=https%3A%2F%2Foutside.example%2F");
  await enterCredentials(page, "member@example.test", "wrong-password");
  await expect(page.getByRole("status")).toHaveText(/Sign-in failed/);
  await expect(page.getByText("Provider fixture error")).toHaveCount(0);

  await page.goto("/login?next=https%3A%2F%2Foutside.example%2F");
  await enterCredentials(page, "member@example.test", "fixture-password");
  await expect(page).toHaveURL(/\/app$/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("status")).toHaveText("You have signed out.");
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
});

test("signing in provisions the personal space through the user's session", async ({ page, request }) => {
  await page.goto("/login");
  await enterCredentials(page, "member@example.test", "fixture-password");
  await expect(page.getByRole("heading", { name: "Private beta" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  const result = await request.get(`${providerURL}/test/provisioned?email=member@example.test`);
  expect((await result.json()).calls).toBeGreaterThan(0);
});

test("a provisioning failure is reported without provider details", async ({ page }) => {
  await page.goto("/login");
  await enterCredentials(page, "no-space@example.test", "fixture-password");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(/personal space could not be set up/);
  await expect(page.getByText("Provider fixture error")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("only a valid invitation code can establish a session and set a password", async ({ page }) => {
  await page.goto("/auth/confirm?mode=invite");
  await enterCode(page, "invite@example.test", "999999");
  await expect(page.getByRole("status")).toHaveText(/invalid/);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/auth/confirm?mode=invite");
  await enterCode(page, "invite@example.test", "123456");
  await expect(page).toHaveURL(/\/update-password$/);
  await page.getByLabel("New password", { exact: true }).fill("fixture-new-password");
  await page.getByLabel("Confirm new password").fill("fixture-new-password");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("status")).toHaveText("Your password was saved.");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/auth/confirm?mode=invite");
  await enterCode(page, "invite@example.test", "123456");
  await expect(page.getByRole("status")).toHaveText(/invalid/);
  await page.goto("/login");
  await enterCredentials(page, "invite@example.test", "fixture-new-password");
  await expect(page).toHaveURL(/\/app$/);
});

test("default recovery exchanges a PKCE code only in the requesting browser", async ({ page, browser }) => {
  await requestReset(page, "uninvited@example.test");
  await requestReset(page, "recover@example.test");
  const link = `${providerURL}/auth/v1/verify?token=recovery-fixture-link&type=recovery`;
  const response = await page.request.get(link, { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  const callback = new URL(response.headers().location);
  expect(callback.pathname).toBe("/auth/callback");
  expect(callback.searchParams.has("code")).toBe(true);
  callback.searchParams.set("next", "https://outside.example");

  const otherBrowser = await browser.newContext();
  try {
    const otherPage = await otherBrowser.newPage();
    await otherPage.goto(callback.href);
    await expectInvalidEmailLink(otherPage);
    await expect(otherPage).toHaveURL(/\/auth\/callback$/);
    await otherPage.goto(new URL("/app", callback).href);
    await expect(otherPage).toHaveURL(/\/login$/);
  } finally {
    await otherBrowser.close();
  }

  const wrongFlow = new URL(callback);
  wrongFlow.searchParams.set("sb_flow_id", "wrong-flow-id");
  await page.goto(wrongFlow.href);
  await expectInvalidEmailLink(page);

  await page.goto(callback.href);
  await expect(page).toHaveURL(/\/update-password$/);
  await page.getByLabel("New password", { exact: true }).fill("short");
  await page.getByLabel("Confirm new password").fill("short");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("status")).toHaveText(/project’s password rules/);
  await page.getByLabel("New password", { exact: true }).fill("replacement-password");
  await page.getByLabel("Confirm new password").fill("replacement-password");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("status")).toHaveText("Your password was saved.");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto(callback.href);
  await expectInvalidEmailLink(page);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
  await enterCredentials(page, "recover@example.test", "fixture-password");
  await expect(page.getByRole("status")).toHaveText(/Sign-in failed/);
  await enterCredentials(page, "recover@example.test", "replacement-password");
  await expect(page).toHaveURL(/\/app$/);
});

test("a default invite clears the fragment, verifies the recipient, and sets a server session", async ({ page, context }) => {
  const link = `${providerURL}/auth/v1/verify?token=invite-fixture-link&type=invite`;
  await page.goto(link);
  await expect(page.getByRole("button", { name: "Continue to password setup" })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  expect((await context.cookies()).some(({ name }) => name === "sb-127-auth-token")).toBe(false);
  await page.getByLabel("Email", { exact: true }).fill("link-invite@example.test");
  await page.getByRole("button", { name: "Continue to password setup" }).click();
  await expect(page).toHaveURL(/\/update-password$/);
  expect((await context.cookies()).find(({ name }) => name === "sb-127-auth-token"))
    .toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  await page.getByLabel("New password", { exact: true }).fill("link-fixture-password");
  await page.getByLabel("Confirm new password").fill("link-fixture-password");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("status")).toHaveText("Your password was saved.");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto(link);
  await expectInvalidEmailLink(page);
  expect(new URL(page.url()).hash).toBe("");
});

test("an invite cannot sign the browser into a different recipient's account", async ({ page }) => {
  await page.goto(`${providerURL}/auth/v1/verify?token=other-fixture-link&type=invite`);
  await page.getByLabel("Email", { exact: true }).fill("uninvited@example.test");
  await page.getByRole("button", { name: "Continue to password setup" }).click();
  await expectInvalidEmailLink(page);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
});

test("forged tokens and signup fragments cannot establish an app session", async ({ page, baseURL }) => {
  for (const type of ["invite", "signup"]) {
    await page.goto(`/auth/callback#access_token=bad.jwt.token&refresh_token=forged&type=${type}`);
    if (type === "invite") {
      await page.getByLabel("Email", { exact: true }).fill("member@example.test");
      await page.getByRole("button", { name: "Continue to password setup" }).click();
    }
    await expectInvalidEmailLink(page);
    await expect(page).toHaveURL(`${baseURL}/auth/callback`);
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("an invite rejects tokens taken from different sessions of the same account", async ({ page }) => {
  async function tokensFor(link: string) {
    const response = await page.request.get(`${providerURL}/auth/v1/verify?token=${link}&type=invite`, { maxRedirects: 0 });
    return new URLSearchParams(new URL(response.headers().location).hash.slice(1));
  }

  const first = await tokensFor("pair-one");
  const second = await tokensFor("pair-two");
  first.set("refresh_token", second.get("refresh_token")!);
  await page.goto(`/auth/callback#${first}`);
  await page.getByLabel("Email", { exact: true }).fill("link-other@example.test");
  await page.getByRole("button", { name: "Continue to password setup" }).click();
  await expectInvalidEmailLink(page);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
});

test("a generic OTP or OAuth code exchange leaves no recovery session", async ({ page }) => {
  for (const token of ["wrong-flow-fixture-link", "generic-otp-fixture-link"]) {
    await requestReset(page, "recover@example.test");
    await page.goto(`${providerURL}/auth/v1/verify?token=${token}&type=recovery`);
    await expectInvalidEmailLink(page);
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("a recovery code can land on the Site URL without the SDK recovery event", async ({ page, context }) => {
  await requestReset(page, "recover@example.test");
  const verifier = (await context.cookies()).find(({ name }) => name === "sb-127-auth-token-code-verifier")!;
  // Preserve the valid verifier but remove the SDK suffix that selects PASSWORD_RECOVERY.
  const stored: string = JSON.parse(Buffer.from(verifier.value.slice("base64-".length), "base64url").toString());
  const codeVerifier = stored.split("/")[0];
  expect(stored === `${codeVerifier}/recovery`).toBe(true);
  await context.addCookies([{
    ...verifier,
    value: `base64-${Buffer.from(JSON.stringify(codeVerifier)).toString("base64url")}`,
  }]);

  const response = await page.goto(`${providerURL}/auth/v1/verify?token=recovery-site-fixture-link&type=recovery`);
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(page).toHaveURL(/\/update-password$/);
});

test("relabeling an unrelated OTP or an invite cannot change its verified flow", async ({ page }) => {
  const links = [
    { token: "uninvited-otp", original: "magiclink", relabeled: "invite", email: "member@example.test" },
    { token: "invite-relabel", original: "invite", relabeled: "recovery", email: "link-other@example.test" },
  ];
  for (const { token, original, relabeled, email } of links) {
    const response = await page.request.get(
      `${providerURL}/auth/v1/verify?token=${token}&type=${original}`, { maxRedirects: 0 },
    );
    const fragment = new URLSearchParams(new URL(response.headers().location).hash.slice(1));
    fragment.set("type", relabeled);
    await page.goto(`/auth/callback#${fragment}`);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Continue to password setup" }).click();
    await expectInvalidEmailLink(page);
    await page.goto("/update-password");
    await expect(page).toHaveURL(/\/forgot-password$/);
  }
});

test("an unsupported raw verification token is cleared without completing auth", async ({ page }) => {
  await page.goto("/auth/callback?token_hash=fixture-raw-token&type=invite");
  await expectInvalidEmailLink(page);
  await expect(page).toHaveURL(/\/auth\/callback$/);
  await page.goto("/update-password");
  await expect(page).toHaveURL(/\/forgot-password$/);
});
