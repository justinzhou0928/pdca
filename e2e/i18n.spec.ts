import { expect, test } from "@playwright/test";
import { e2eApiOrigin, ensureTestAdmin } from "./bootstrap";

test.beforeAll(async ({ request }) => {
  await ensureTestAdmin(request);
  const res = await request.get(`${e2eApiOrigin}/api/health`);
  expect(res.ok()).toBeTruthy();
});

test("英文界面可完成注册与主要流程，账号语言偏好刷新后仍生效", async ({ page }) => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await page.goto("/login");
  await page.locator(".login-language select").selectOption("en");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();

  await page.getByRole("tab", { name: "Create account", exact: true }).click();
  await page.getByLabel("Display name").fill("English E2E");
  await page.getByLabel("Email").fill(`english-${suffix}@pdca.local`);
  await page.getByLabel("Password").fill("english-password-123");
  await page.getByRole("button", { name: "Create account and continue", exact: true }).click();

  await page.locator(".profile-trigger").click();
  await expect(page.getByRole("menuitem", { name: "Sign out", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitemradio", { name: "English", exact: true })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.locator(".nav")).toContainText("Today");
  await expect(page.locator(".top-search input")).toHaveAttribute(
    "placeholder",
    "Search objectives",
  );

  // Language lives in the account menu (preferences), not as a persistent sidebar select.
  // Persist the language on the account: switch away and back, then remove the local value.
  const firstSave = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/me/preferences") && response.request().method() === "PATCH",
  );
  await page.getByRole("menuitemradio", { name: "简体中文", exact: true }).click();
  await firstSave;
  await page.locator(".profile-trigger").click();
  const secondSave = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/me/preferences") && response.request().method() === "PATCH",
  );
  await page.getByRole("menuitemradio", { name: "English", exact: true }).click();
  await secondSave;
  await expect(page.locator(".nav")).toContainText("Today");

  await page.evaluate(() => localStorage.removeItem("pdca.locale"));
  await page.reload();
  await expect(page.locator(".nav")).toContainText("Today");

  await page.locator(".nav").getByRole("link", { name: "Objectives", exact: true }).click();
  await expect(page.getByRole("heading", { name: "What do we want to achieve?" })).toBeVisible();
  await page.getByRole("button", { name: "New objective", exact: true }).click();
  await page.getByLabel("Objective title").fill(`English objective ${suffix}`);
  await page.getByLabel("Success criteria").fill("A measurable outcome is verified.");
  await page.getByRole("button", { name: "Create objective", exact: true }).click();
  await expect(
    page.locator(".objective-card", { hasText: `English objective ${suffix}` }),
  ).toBeVisible();
});
