import { expect, test } from "@playwright/test";

test("the production landing page adapts to narrow and wide viewports", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const response = await page.goto("/");
  const heading = page.getByRole("heading", { level: 1, name: "Universal Budgeting" });

  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle("Universal Budgeting");
  await expect(heading).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  const narrowFontSize = await heading.evaluate(
    (element) => parseFloat(getComputedStyle(element).fontSize),
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect
    .poll(() => heading.evaluate((element) => parseFloat(getComputedStyle(element).fontSize)))
    .toBeGreaterThan(narrowFontSize);
});
