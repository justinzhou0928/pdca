import { expect, test, type Page } from "@playwright/test";
import { e2eApiOrigin, ensureTestAdmin } from "./bootstrap";

test.beforeAll(async ({ request }) => {
  await ensureTestAdmin(request);
  const res = await request.get(`${e2eApiOrigin}/api/health`);
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { status?: string; database?: string };
  expect(body.status).toBe("ok");
  expect(body.database).toBeTruthy();
});

async function register(page: Page): Promise<void> {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await page.goto("/login");
  await page.getByRole("tab", { name: "创建账号" }).click();
  await page.getByLabel("显示名称").fill("日历 E2E 用户");
  await page.getByLabel("邮箱").fill(`calendar-${suffix}@pdca.local`);
  await page.getByLabel("密码").fill("calendar-password-123");
  await page.getByRole("button", { name: "注册并进入工作台" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.locator(".pdcal-root")).toBeVisible();
}

async function todayInput(page: Page): Promise<string> {
  return page.evaluate(() => {
    const date = new Date();
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  });
}

async function createReminderTask(page: Page, title: string, time: string): Promise<void> {
  await page.getByRole("button", { name: "新建任务", exact: true }).click();
  const modal = page.locator(".modal-card");
  await expect(modal).toBeVisible();
  await modal.getByLabel("任务标题").fill(title);
  await modal.getByLabel("截止日期").fill(await todayInput(page));
  await modal.getByRole("button", { name: "具体时间", exact: true }).click();
  await modal.getByLabel("截止时刻").fill(time);
  await modal.getByRole("button", { name: "提前 1 天", exact: true }).click();
  await modal.getByRole("button", { name: "创建任务", exact: true }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.locator(".toast").last()).toContainText("任务已创建");
}

test("今日页一屏日历：统一新建弹窗创建定期任务并处理界面内提醒", async ({ page }) => {
  await register(page);
  const today = await todayInput(page);
  await expect(page.locator(".page-hero--today")).toBeVisible();
  await expect(page.locator(".page-hero--today .page-hero__kicker")).toContainText("今日 ·");
  const pageTitle = page.getByRole("heading", { level: 1 });
  await expect(pageTitle).toContainText("今天，把重要的事往前推一步");
  await expect(page.locator(".cal-rail")).toBeVisible();
  await expect(page.getByRole("button", { name: "新建定期任务" })).toHaveCount(0);
  await expect(page.locator(".page-hero--today .today-summary__chip")).toHaveCount(3);
  await expect(page.locator(".page-hero--today .page-hero__actions")).toContainText("新建任务");
  await expect(page.locator(".today-subline")).toHaveCount(0);

  // One entry: the dialog holds recurrence and reminder sections.
  const recurringTitle = `E2E 每周复盘 ${Date.now()}`;
  await page.getByRole("button", { name: "新建任务", exact: true }).click();
  const dialog = page.locator(".modal-card");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("重复", { exact: true })).toBeVisible();
  await expect(dialog.getByText("提醒", { exact: true }).first()).toBeVisible();
  await dialog.getByLabel("任务标题").fill(recurringTitle);
  await dialog.getByLabel("截止日期").fill(today);
  await dialog.getByRole("button", { name: "每周", exact: true }).click();
  await expect(dialog.locator('.weekday-picker button[aria-pressed="true"]')).toHaveCount(1);
  await dialog.getByRole("button", { name: "创建任务", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".toast").last()).toContainText("定期任务已创建");
  await expect(page.locator(".pdcal-wrap")).toContainText(recurringTitle);
  await expect(page.locator(".cal-rail")).toContainText(recurringTitle);
  await expect(page.locator(".cal-rail")).toContainText("定期");

  // The series materializes future occurrences: next week's week view shows it.
  await page.getByRole("tab", { name: "周", exact: true }).click();
  await expect(page.locator(".pdcal-wrap--week")).toBeVisible();
  await page.getByRole("button", { name: "下一段时间" }).click();
  await expect(page.locator(".pdcal-wrap")).toContainText(recurringTitle);
  await page.getByRole("button", { name: "今天", exact: true }).click();
  await page.getByRole("tab", { name: "月", exact: true }).click();
  await expect(page.locator(".pdcal-wrap--month")).toBeVisible();

  // Year view: 12 compact months, still one page; next year's occurrences load on demand.
  const currentYear = Number(today.slice(0, 4));
  await page.getByRole("tab", { name: "年", exact: true }).click();
  await expect(page.locator(".pdcal-wrap--year")).toBeVisible();
  await expect(page.locator(".pdcal-month")).toHaveCount(12);
  await expect(page.locator(".pdcal-month").first()).toContainText("1月");
  await expect(page.locator(".cal-head h2")).toContainText(String(currentYear));
  await expect(page.locator(".today-summary .today-summary__chip")).toHaveCount(3);
  await expect(page.locator(".today-summary")).toContainText("待检查");
  await expect(page.locator(".today-summary")).not.toContainText("本年");
  await expect(page.locator(".cal-year-bar").first()).toBeVisible();
  await page.getByRole("button", { name: "下一段时间" }).click();
  await expect(page.locator(".cal-head h2")).toContainText(String(currentYear + 1));
  await expect(page.locator(".cal-year-bar").first()).toBeVisible();
  await page.getByRole("button", { name: "今天", exact: true }).click();
  await expect(page.locator(".cal-head h2")).toContainText(String(currentYear));
  await page.getByRole("tab", { name: "月", exact: true }).click();
  await expect(page.locator(".pdcal-wrap--month")).toBeVisible();

  // A reminder is due immediately when its lead time is already in the past.
  const snoozeTitle = `E2E 稍后提醒 ${Date.now()}`;
  await createReminderTask(page, snoozeTitle, "23:50");
  await expect(page.locator(".reminder-bell")).toHaveAttribute("aria-label", "界面内提醒 1 条");
  const snoozeItem = page.locator(".cal-item", { hasText: snoozeTitle });
  await expect(snoozeItem).toContainText("待提醒");
  await snoozeItem.getByRole("button", { name: "稍后", exact: true }).click();
  await expect(page.locator(".toast").last()).toContainText("10 分钟后再提醒你");
  await expect(page.locator(".reminder-count")).toHaveCount(0);

  const readTitle = `E2E 知道了 ${Date.now()}`;
  await createReminderTask(page, readTitle, "23:45");
  await expect(page.locator(".reminder-bell")).toHaveAttribute("aria-label", "界面内提醒 1 条");
  const readItem = page.locator(".cal-item", { hasText: readTitle });
  await readItem.getByRole("button", { name: "知道了", exact: true }).click();
  await expect(page.locator(".toast").last()).toContainText("已标记为知道了");
  await expect(page.locator(".reminder-count")).toHaveCount(0);

  const allTitle = `E2E 全部已读 ${Date.now()}`;
  await createReminderTask(page, allTitle, "23:40");
  await expect(page.locator(".reminder-bell")).toHaveAttribute("aria-label", "界面内提醒 1 条");
  await page.locator(".cal-rail").getByRole("button", { name: "全部已读", exact: true }).click();
  await expect(page.locator(".toast").last()).toContainText("到期提醒已全部标为已读");
  await expect(page.locator(".reminder-count")).toHaveCount(0);

  // Desktop stays on one screen and keeps the selected-day rail internally scrollable.
  const scrollHeight = Number(await page.evaluate("document.documentElement.scrollHeight"));
  const innerHeight = Number(await page.evaluate("window.innerHeight"));
  const calendar = (await page.locator(".pdcal-wrap").boundingBox())?.height ?? 0;
  const rail = (await page.locator(".cal-rail").boundingBox())?.height ?? 0;
  expect(scrollHeight).toBeLessThanOrEqual(innerHeight);
  expect(calendar).toBeGreaterThan(200);
  expect(rail).toBeGreaterThan(200);
  await expect(page.locator(".pdcal-day.is-selected")).toHaveCount(1);
});

test.describe("UTC browser timezone", () => {
  test.use({ timezoneId: "UTC" });

  test("a weekly series created by a UTC browser appears on the browser's today", async ({
    page,
  }) => {
    await register(page);
    const today = await todayInput(page);
    const title = `E2E UTC 每周复盘 ${Date.now()}`;
    await page.getByRole("button", { name: "新建任务", exact: true }).click();
    const dialog = page.locator(".modal-card");
    await dialog.getByLabel("任务标题").fill(title);
    await dialog.getByLabel("截止日期").fill(today);
    await dialog.getByRole("button", { name: "每周", exact: true }).click();
    await dialog.getByRole("button", { name: "创建任务", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".toast").last()).toContainText("定期任务已创建");
    await expect(page.locator(".cal-rail")).toContainText(title);
  });
});
