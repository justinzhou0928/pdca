import { expect, test, type Page } from "@playwright/test";

/** 端口被残留进程占用时，健康检查可能命中连着主库的旧服务；这里强制断言测试库，失败即停。 */
test.beforeAll(async ({ request }) => {
  const res = await request.get("http://127.0.0.1:3000/api/health");
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { database?: string };
  expect(body.database, "e2e 必须跑在 pdca_test；若失败，先清理占用 3000 端口的残留进程").toBe("pdca_test");
});

/** 先登录（管理员个人租户），再跑业务流程。凭证由 playwright.config 从 .env.local 注入。 */
async function login(page: Page): Promise<void> {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!email || !password) throw new Error("缺少 e2e 登录环境变量");

  await page.goto("/login");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByRole("button", { name: "退出" })).toBeVisible();
}

/** 页面头部新建事项：页头按钮 → 弹窗 → 创建 → 到事项列表确认。 */
async function createItem(page: Page, title: string): Promise<void> {
  await page.getByRole("button", { name: /新建事项/ }).click();
  await page.getByLabel("标题").fill(title);
  await page.getByRole("button", { name: "创建事项" }).click();
  await page.goto("/items");
  await expect(page.locator(".row", { hasText: title })).toBeVisible();
}

/** 从事项表打开抽屉，再进入完整详情。 */
async function openDetail(page: Page, title: string): Promise<void> {
  await page
    .locator(".row", { hasText: title })
    .getByRole("button", { name: title, exact: true })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: /完整详情/ }).click();
}

test("未登录访问首页显示登录页", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "登录", exact: true })).toBeVisible();
  await expect(page.locator(".nav")).toHaveCount(0);
});

test("创建事项、开始执行并记录日志", async ({ page }) => {
  await login(page);

  const title = `E2E 比价 ${Date.now()}`;

  await createItem(page, title);
  const row = page.locator(".row", { hasText: title });

  await row.getByRole("button", { name: title, exact: true }).click();
  const peek = page.getByRole("dialog");
  await peek.getByRole("button", { name: "开始执行" }).click();
  await page.keyboard.press("Escape");

  // 开始执行后，从侧栏进入“执行中”筛选再打开该事项。
  await page.locator(".nav").getByRole("link", { name: "全部事项" }).click();
  await page.getByRole("tab", { name: "执行中" }).click();
  await openDetail(page, title);

  await expect(page.locator(".item-head__meta").getByText("执行中")).toBeVisible();
  await page.getByLabel("执行记录").fill("完成首轮询价");
  await page.getByRole("button", { name: "添加记录" }).click();
  await expect(page.locator(".log-list")).toContainText("完成首轮询价");

  await page.locator(".nav").getByRole("link", { name: "全部事项" }).click();
  await page.getByLabel("搜索事项").fill(title);
  await expect(page.locator(".row", { hasText: title })).toBeVisible();
});

test("编辑事项并改期", async ({ page }) => {
  await login(page);

  const title = `E2E 编辑 ${Date.now()}`;
  await createItem(page, title);
  await openDetail(page, title);

  await page.locator(".item-head__actions").getByText("更多", { exact: true }).click();
  await page.getByText("编辑事项", { exact: true }).click();
  await page.getByLabel("标题").fill(`${title} 改`);
  await page.getByLabel("截止").fill("2026-12-31");
  await page.getByLabel("截止").press("Tab");
  await page.getByRole("button", { name: "保存更改" }).click();

  await expect(page.getByRole("heading", { name: `${title} 改` })).toBeVisible();
  await expect(page.locator(".item-head__meta")).toContainText("12-31");
});

test("移动端底部新建入口默认只展示标题", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);

  const title = `E2E 移动新建 ${Date.now()}`;
  await page.locator(".mobile-tabs__add").click();
  await expect(page.getByLabel("标题")).toBeVisible();
  await expect(page.getByLabel("截止")).toBeHidden();

  await page.getByLabel("标题").fill(title);
  await page.getByRole("button", { name: "创建事项" }).click();
  await page.goto("/items");
  await expect(page.locator(".row", { hasText: title })).toBeVisible();
});

test("周回顾与全部事项导航有 active 反馈", async ({ page }) => {
  await login(page);

  await page.goto("/weekly");
  await expect(page.locator(".ant-menu-item-selected")).toHaveText("周回顾");

  await page.goto("/items");
  await expect(page.locator(".ant-menu-item-selected")).toHaveText("全部事项");
});

test("未达成顺延到下一轮，并转换改进项", async ({ page }) => {
  await login(page);

  const title = `E2E 检查 ${Date.now()}`;
  const marker = `E2E 改进项 ${Date.now()}`;

  await createItem(page, title);
  await openDetail(page, title);
  await page.getByRole("button", { name: "开始执行" }).click();

  const form = page.locator(".review-form");
  await form.getByText("未达成", { exact: true }).click();
  await page.getByLabel("原因").fill("E2E 测试原因");
  await page.getByLabel("下一步").fill(marker);
  await form.getByText("安排下一轮", { exact: true }).click();

  await expect(page.getByLabel("下一轮截止")).toBeVisible();
  await page.getByRole("button", { name: "提交检查" }).click();

  await expect(page.getByText(/已生成 1 条下一轮事项/)).toBeVisible();
  await expect(page.getByText("已归档", { exact: true })).toBeVisible();

  await page.locator(".nav").getByRole("link", { name: "改进项", exact: true }).click();
  const action = page.locator(".action-line", { hasText: marker });
  await expect(action).toBeVisible();
  await action.getByRole("button", { name: "转为事项" }).click();
  await expect(page.getByText(/已将「E2E 改进项/)).toBeVisible();

  await page.getByRole("tab", { name: /已转化/ }).click();
  const converted = page.locator(".action-line", { hasText: marker });
  await expect(converted.getByText("已转为事项")).toBeVisible();
});

test("达成必须填写实际结果，填完才能完成", async ({ page }) => {
  await login(page);

  const title = `E2E 达成 ${Date.now()}`;
  await createItem(page, title);
  await openDetail(page, title);
  await page.getByRole("button", { name: "开始执行" }).click();

  const form = page.locator(".review-form");
  await form.getByText("达成", { exact: true }).click();
  await expect(form.getByRole("button", { name: "提交检查" })).toBeDisabled();
  await expect(page.locator(".item-head__meta").getByText("执行中")).toBeVisible();

  await form.getByLabel("实际结果").fill("3 家报价已比完，推荐 A 方案");
  await form.getByRole("button", { name: "提交检查" }).click();
  await expect(page.getByText("已达成，事项转为完成。")).toBeVisible();
  await expect(page.locator(".item-head__meta").getByText("已完成")).toBeVisible();
  await expect(page.getByText("实际结果")).toBeVisible();
});
