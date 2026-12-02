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
  await page.getByRole("button", { name: "登录" }).click();
  await expect(page.getByRole("button", { name: "退出" })).toBeVisible();
}

/** 页面头部新建事项：页头按钮 → 弹窗 → 创建。 */
async function createItem(page: Page, title: string): Promise<void> {
  await page.getByRole("button", { name: /新建事项/ }).click();
  await page.getByLabel("标题").fill(title);
  await page.getByRole("button", { name: "创建事项" }).click();
  await expect(page.locator(".row", { hasText: title })).toBeVisible();
}

test("未登录访问首页显示登录页", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "登录" })).toBeVisible();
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
  await page
    .locator(".row", { hasText: title })
    .getByRole("button", { name: title, exact: true })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: /完整详情/ }).click();

  await expect(page.locator(".item-head__meta").getByText("执行中")).toBeVisible();
  await page.getByLabel("执行记录").fill("完成首轮询价");
  await page.getByRole("button", { name: "添加记录" }).click();
  await expect(page.locator(".log-entry")).toContainText("完成首轮询价");

  await page.locator(".nav").getByRole("link", { name: "全部事项" }).click();
  await page.getByLabel("搜索事项").fill(title);
  await expect(page.locator(".row", { hasText: title })).toBeVisible();
});

test("编辑事项并改期", async ({ page }) => {
  await login(page);

  const title = `E2E 编辑 ${Date.now()}`;
  await createItem(page, title);
  await page
    .locator(".row", { hasText: title })
    .getByRole("button", { name: title, exact: true })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: /完整详情/ }).click();

  await page.locator(".item-head__actions").getByText("更多", { exact: true }).click();
  await page.getByRole("button", { name: "编辑事项" }).click();
  await page.getByLabel("标题").fill(`${title} 改`);
  await page.getByLabel("截止").fill("2026-12-31");
  await page.getByRole("button", { name: "保存更改" }).click();

  await expect(page.locator("h1")).toHaveText(`${title} 改`);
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
  await expect(page.locator(".row", { hasText: title })).toBeVisible();
});

test("周回顾与账号管理导航有 active 反馈", async ({ page }) => {
  await login(page);

  await page.goto("/weekly");
  await expect(page.locator(".pdca__tool--on")).toHaveText("周回顾");

  await page.goto("/admin/users");
  await expect(page.locator(".pdca__tool--on")).toHaveText("账号管理");
});

test("未达成顺延到下一轮，并转换改进项", async ({ page }) => {
  await login(page);

  const title = `E2E 检查 ${Date.now()}`;
  const marker = `E2E 改进项 ${Date.now()}`;

  await createItem(page, title);
  await page
    .locator(".row", { hasText: title })
    .getByRole("button", { name: title, exact: true })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: /完整详情/ }).click();
  await page.getByRole("button", { name: "开始执行" }).click();

  const form = page.locator(".review-form");
  await form.getByText("未达成", { exact: true }).click();
  await page.getByLabel("原因").fill("E2E 测试原因");
  await page.getByLabel("下一步").fill(marker);
  await page
    .locator(".review-form__outcome")
    .getByText("安排下一轮", { exact: true })
    .click();

  await expect(page.getByLabel("下一轮截止")).toBeVisible();
  await page.getByRole("button", { name: "提交检查" }).click();

  await expect(page.getByText(/已生成 1 条下一轮事项/)).toBeVisible();
  await expect(page.getByText("已归档", { exact: true })).toBeVisible();

  await page.locator(".nav").getByRole("link", { name: "改进项", exact: true }).click();
  const action = page.locator(".action-line", { hasText: marker });
  await expect(action).toBeVisible();
  await action.getByRole("button", { name: "转为事项" }).click();
  await expect(page.getByText(/已将「E2E 改进项/)).toBeVisible();

  await page.getByRole("button", { name: /已转化/ }).click();
  const converted = page.locator(".action-line", { hasText: marker });
  await expect(converted.getByText("已转为事项")).toBeVisible();
});

test("达成必须填写实际结果，填完才能完成", async ({ page }) => {
  await login(page);

  const title = `E2E 达成 ${Date.now()}`;
  await createItem(page, title);
  await page
    .locator(".row", { hasText: title })
    .getByRole("button", { name: title, exact: true })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: /完整详情/ }).click();
  await page.getByRole("button", { name: "开始执行" }).click();

  const form = page.locator(".review-form");
  await form.getByText("达成", { exact: true }).click();
  await expect(form.getByRole("button", { name: "提交检查" })).toBeDisabled();
  await expect(page.locator(".item-head__meta").getByText("执行中")).toBeVisible();

  await form.getByLabel("实际结果").fill("3 家报价已比完，推荐 A 方案");
  await form.getByRole("button", { name: "提交检查" }).click();
  await expect(page.getByText("已达成，事项转为完成。")).toBeVisible();
  await expect(page.locator(".item-head__meta").getByText("已完成")).toBeVisible();
  await expect(page.getByText("实际结果：")).toBeVisible();
});

test("管理员创建账号并自动开通个人租户", async ({ page }) => {
  await login(page);

  const email = `e2e-user-${Date.now()}@pdca.local`;
  const password = "E2e-pass-12345";

  await page.locator(".nav").getByRole("link", { name: "账号管理", exact: true }).click();
  await page.getByRole("button", { name: "创建账号" }).click();
  await page.getByLabel("姓名").fill("E2E 新用户");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel(/初始密码/).fill(password);
  await page.getByRole("button", { name: "确认创建" }).click();
  await expect(page.getByText(new RegExp(`已创建 ${email}`))).toBeVisible();
  await expect(page.locator(".audit-row", { hasText: email }).first()).toContainText("创建账号");

  await page.getByRole("button", { name: "退出" }).click();
  await page.goto("/login");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登录" }).click();
  await expect(page.locator(".nav")).toBeVisible();

  // 新用户的个人租户应当是空的，验证租户隔离
  await expect(page.locator(".row")).toHaveCount(0);
});

test("切换账号不泄漏上一个账号的查询缓存", async ({ page }) => {
  const email = `e2e-cache-${Date.now()}@pdca.local`;
  const password = "E2e-cache-12345";
  const marker = `E2E 缓存隔离 ${Date.now()}`;

  // 1) 管理员建号
  await login(page);
  await page.locator(".nav").getByRole("link", { name: "账号管理", exact: true }).click();
  await page.getByRole("button", { name: "创建账号" }).click();
  await page.getByLabel("姓名").fill("E2E 缓存测试");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel(/初始密码/).fill(password);
  await page.getByRole("button", { name: "确认创建" }).click();
  await expect(page.getByText(new RegExp(`已创建 ${email}`))).toBeVisible();

  // 2) 新账号建一条自己的事项，填满前端查询缓存（SPA 内切换，不整页刷新，才能暴露缓存泄漏）
  await page.getByRole("button", { name: "退出" }).click();
  await expect(page.getByRole("button", { name: "登录" })).toBeVisible();
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码", { exact: true }).fill(password);
    await page.getByRole("button", { name: "登录" }).click();
    await page.locator(".nav").waitFor();
    await createItem(page, marker);

  // 3) 切回管理员：旧账号的事项绝不能出现在新会话里（缓存未清时会因 staleTime 短暂可见）
  await page.getByRole("button", { name: "退出" }).click();
  await expect(page.getByRole("button", { name: "登录" })).toBeVisible();
  await page.getByLabel("邮箱").fill(process.env.BOOTSTRAP_ADMIN_EMAIL ?? "");
  await page.getByLabel("密码", { exact: true }).fill(process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "");
  await page.getByRole("button", { name: "登录" }).click();
  await page.locator(".nav").waitFor();
  await expect(page.locator(".row", { hasText: marker })).toHaveCount(0);

  // 4) 清理测试账号
  await page.locator(".nav").getByRole("link", { name: "账号管理", exact: true }).click();
  await page.getByLabel("搜索账号").fill(email);
  await page.locator(".row", { hasText: email }).getByText("更多", { exact: true }).click();
  await page.locator(".row", { hasText: email }).getByRole("button", { name: "删除账号" }).click();
  await page.getByLabel("确认邮箱").fill(email);
  await page.getByRole("button", { name: "强制删除" }).click();
  await expect(page.getByText(new RegExp(`已删除 ${email}`))).toBeVisible();
});

test("管理员重置密码、禁用并删除账号", async ({ page }) => {
  const email = `e2e-manage-${Date.now()}@pdca.local`;
  const initialPassword = "E2e-pass-12345";
  const newPassword = "E2e-new-pass-12345";

  await login(page);
  await page.locator(".nav").getByRole("link", { name: "账号管理", exact: true }).click();
  await page.getByRole("button", { name: "创建账号" }).click();
  await page.getByLabel("姓名").fill("E2E 待管理用户");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel(/初始密码/).fill(initialPassword);
  await page.getByRole("button", { name: "确认创建" }).click();
  await expect(page.getByText(new RegExp(`已创建 ${email}`))).toBeVisible();

  await page.getByLabel("搜索账号").fill(email);
  const row = page.locator(".row", { hasText: email });
  await expect(row).toBeVisible();
  await row.getByText("更多", { exact: true }).click();
  await row.getByRole("button", { name: "重置密码" }).click();
  await page.getByLabel("新密码（至少 8 位）").fill(newPassword);
  await page.getByRole("button", { name: "确认重置" }).click();
  await expect(page.getByText(new RegExp(`已重置 ${email}`))).toBeVisible();

  await page.getByRole("button", { name: "退出" }).click();
  await page.goto("/login");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码", { exact: true }).fill(newPassword);
  await page.getByRole("button", { name: "登录" }).click();
  await expect(page.locator(".nav")).toBeVisible();

  const itemTitle = `E2E 待删除 ${Date.now()}`;
  await createItem(page, itemTitle);

  await page.getByRole("button", { name: "退出" }).click();
  await login(page);
  await page.locator(".nav").getByRole("link", { name: "账号管理", exact: true }).click();
  await page.getByLabel("搜索账号").fill(email);

  const manageRow = page.locator(".row", { hasText: email });
  await manageRow.getByText("更多", { exact: true }).click();
  await manageRow.getByRole("button", { name: "禁用账号" }).click();
  await page.getByLabel("禁用原因（可留空）").fill("E2E 禁用");
  await page.getByRole("button", { name: "确认禁用" }).click();
  await expect(page.getByText("已禁用", { exact: true })).toBeVisible();

  await page.locator(".row", { hasText: email }).getByText("更多", { exact: true }).click();
  await page.locator(".row", { hasText: email }).getByRole("button", { name: "删除账号" }).click();
  await expect(page.getByText(/个人空间 1 个/)).toBeVisible();
  await expect(page.getByText(/永久清空该用户的全部业务数据/)).toBeVisible();
  await page.getByLabel("确认邮箱").fill(email);
  await page.getByRole("button", { name: "强制删除" }).click();
  await expect(page.getByText(new RegExp(`已删除 ${email}，业务数据已清空`))).toBeVisible();
  await expect(page.locator(".row", { hasText: email })).toHaveCount(0);
});
