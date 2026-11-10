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

test("recovery does not disclose account existence and verifies the emailed code", async ({ page }) => {
  const requestReset = async (email: string) => {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset code" }).click();
    await expect(page.getByRole("status")).toHaveText(
      "If this address is eligible, you’ll receive an email with a reset code.",
    );
  };
  await requestReset("uninvited@example.test");
  await requestReset("recover@example.test");
  const confirmationPath = "/auth/confirm?mode=recovery";
  await expect(page.getByRole("link", { name: "Enter a reset code" })).toHaveAttribute("href", confirmationPath);
  await page.goto(confirmationPath);
  await enterCode(page, "recover@example.test", "654321");
  await expect(page).toHaveURL(/\/update-password$/);
  await page.getByLabel("New password", { exact: true }).fill("short");
  await page.getByLabel("Confirm new password").fill("short");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("status")).toHaveText(/project’s password rules/);
  await page.getByLabel("New password", { exact: true }).fill("replacement-password");
  await page.getByLabel("Confirm new password").fill("replacement-password");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("status")).toHaveText("Your password was saved.");
});

test("the Google callback stays disabled and ignores an external destination", async ({ page }) => {
  await page.goto("/auth/callback?code=fixture&next=%2F%2Foutside.example");
  await expect(page).toHaveURL(/\/login\?status=oauth-disabled$/);
  await expect(page.getByRole("status")).toHaveText(/Google sign-in is unavailable/);
});
