import { expect, test, type Page } from "@playwright/test";
import { e2eApiOrigin, ensureTestAdmin } from "./bootstrap";

/** Fail fast if another process is answering on the API port instead of the e2e server. */
test.beforeAll(async ({ request }) => {
  await ensureTestAdmin(request);
  const res = await request.get(`${e2eApiOrigin}/api/health`);
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { status?: string; database?: string };
  expect(body.status).toBe("ok");
  expect(body.database).toBeTruthy();
});

/** Every test creates an isolated account with local email/password authentication. */
async function register(page: Page, expectLogout = true): Promise<void> {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await page.goto("/login");
  await page.getByRole("tab", { name: "创建账号" }).click();
  await page.getByLabel("显示名称").fill("E2E 用户");
  await page.getByLabel("邮箱").fill(`e2e-${suffix}@pdca.local`);
  await page.getByLabel("密码").fill("e2e-password-123");
  await page.getByRole("button", { name: "注册并进入工作台" }).click();
  if (expectLogout) {
    await expect(page.locator(".profile-trigger")).toBeVisible();
  } else {
    await expect(page.locator(".nav")).toBeVisible();
  }
}

async function openObjectives(page: Page): Promise<void> {
  await page.locator(".nav").getByRole("link", { name: "目标", exact: true }).click();
  await expect(page.getByRole("heading", { name: "我们要达成什么" })).toBeVisible();
}

async function createObjective(page: Page, title: string): Promise<void> {
  await page.getByRole("button", { name: "新建目标" }).click();
  await page.getByLabel("目标标题").fill(title);
  await page.getByLabel("成功标准").fill("第一轮访谈完成，并产出一份可复盘的访谈纪要。");
  await page.getByRole("button", { name: "创建目标" }).click();
  await expect(page.locator(".objective-card", { hasText: title })).toBeVisible();
  await page.locator(".objective-card", { hasText: title }).click();
  await expect(page).toHaveURL(/\/objectives\/\d+$/);
}

test("未登录访问首页显示本地登录/注册页", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".login-card")).toBeVisible();
  await expect(page.getByRole("tab", { name: "登录", exact: true })).toBeVisible();
  await expect(page.locator(".nav")).toHaveCount(0);
});

test("桌面运行模式在账户菜单提供本地数据入口并隐藏退出登录", async ({ page }) => {
  await page.route("**/api/setup/status", (route) =>
    route.fulfill({
      json: {
        setupRequired: false,
        desktop: true,
        dataDir: "C:\\Users\\E2E\\AppData\\Roaming\\PDCA",
        logDir: "C:\\Users\\E2E\\AppData\\Roaming\\PDCA\\logs",
      },
    }),
  );
  await register(page, false);
  await page.locator(".profile-trigger").click();
  await expect(page.getByRole("menuitem", { name: "退出登录", exact: true })).toHaveCount(0);
  await expect(page.getByRole("menuitemradio", { name: "简体中文", exact: true })).toBeVisible();
  await page.getByRole("menuitem", { name: "本地数据与备份…", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "本地数据与备份" })).toBeVisible();
  await expect(page.getByText("C:\\Users\\E2E\\AppData\\Roaming\\PDCA\\logs")).toBeVisible();
  await expect(page.getByRole("heading", { name: "备份与恢复" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "关于 PDCA" })).toBeVisible();
  await page
    .getByRole("dialog", { name: "本地数据与备份" })
    .locator(".modal-footer")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  await expect(page.getByRole("dialog", { name: "本地数据与备份" })).toHaveCount(0);
});

test("网页运行模式保留退出登录且不显示桌面专属入口", async ({ page }) => {
  await register(page);
  await page.locator(".profile-trigger").click();
  await expect(page.getByRole("menuitem", { name: "退出登录", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "本地数据与备份…", exact: true })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "退出应用", exact: true })).toHaveCount(0);
});

test("新建目标、拆任务、写检查并把下一步变成任务", async ({ page }) => {
  await register(page);
  await openObjectives(page);

  const title = `E2E 交付周期 ${Date.now()}`;
  const nextStep = `把发现整理成访谈纪要 ${Date.now()}`;
  await createObjective(page, title);
  // 新目标默认是白板视图；这条用例验证清单（稿纸）路径。
  await page.getByRole("button", { name: "稿纸", exact: true }).click();

  await page.getByRole("button", { name: "添加任务" }).click();
  await page.getByLabel("任务标题").fill("完成第一轮访谈");
  await page.getByRole("button", { name: "创建任务" }).click();
  await expect(page.locator(".task-tree")).toContainText("完成第一轮访谈");

  await page.getByRole("button", { name: "完成任务 完成第一轮访谈" }).click();
  await expect(page.getByRole("button", { name: "重新打开任务 完成第一轮访谈" })).toBeVisible();

  await page.getByRole("button", { name: /写检查/ }).click();
  await expect(page.locator(".drawer")).toBeVisible();
  await page.locator("#checkin-result").fill("完成第一轮访谈，得到 3 条关键发现。");
  await page.locator("#checkin-next").fill(nextStep);
  await page.getByRole("button", { name: /提交检查/ }).click();
  await expect(page.locator(".drawer")).toHaveCount(0);
  await expect(page.locator(".toast").last()).toContainText("检查已提交");
  await expect(page.locator(".task-tree")).toContainText(nextStep);

  await page.getByRole("button", { name: /写检查/ }).click();
  await expect(page.locator(".drawer-context--previous")).toContainText("上一轮行动");
  await expect(page.locator(".drawer-context--previous")).toContainText(nextStep);
  await expect(page.locator(".drawer-context--previous")).toContainText("后续任务");
  await page.getByRole("button", { name: "取消", exact: true }).click();

  await page.locator(".detail-tabs .detail-tab").nth(1).click();
  await expect(page.locator(".checkin-card").first()).toContainText(
    "完成第一轮访谈，得到 3 条关键发现。",
  );
});

test("检查可以完成目标并要求复盘，之后可以重开", async ({ page }) => {
  await register(page);
  await openObjectives(page);

  const title = `E2E 达成复盘 ${Date.now()}`;
  await createObjective(page, title);

  await page.getByRole("button", { name: /写检查/ }).click();
  await page.locator("#checkin-result").fill("实际结果达到成功标准。");
  await page.getByRole("button", { name: "完成并复盘", exact: true }).click();
  await page.locator("#checkin-retrospective").fill("把有效做法记录成团队模板。");
  await page.getByRole("button", { name: /提交检查/ }).click();
  await expect(page.getByRole("alertdialog")).toContainText("取消未完成任务并完成");
  await page.getByRole("button", { name: "取消未完成任务并完成" }).click();

  await expect(page.locator(".detail-tags .status-pill").first()).toHaveText("已达成");
  await expect(page.getByRole("button", { name: "重开目标" })).toBeVisible();
  await expect(page.getByRole("button", { name: /写检查/ })).toHaveCount(0);

  await page.getByRole("button", { name: "重开目标" }).click();
  await expect(page.locator(".detail-tags .status-pill").first()).toHaveText("正常推进");
  await expect(page.getByRole("button", { name: /写检查/ })).toBeVisible();
});

test("项目所有者生成邀请链接，另一用户注册后通过链接加入", async ({ browser }) => {
  const projectName = `邀请测试项目 ${Date.now()}`;
  const inviteEmail = `invitee-${Date.now()}@pdca.local`;
  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  await register(ownerPage);

  await ownerPage.locator(".project-switch").click();
  await ownerPage.getByRole("menuitem", { name: "项目设置", exact: true }).click();
  await expect(ownerPage.getByRole("button", { name: "导出项目数据" })).toBeVisible();
  await ownerPage.locator("#settings-project-name").fill(projectName);
  await ownerPage.getByRole("button", { name: "保存", exact: true }).click();
  await ownerPage.getByPlaceholder("成员邮箱").fill(inviteEmail);
  await ownerPage.getByRole("button", { name: "添加", exact: true }).click();
  const linkInput = ownerPage.locator("input[readonly]");
  await expect(linkInput).toBeVisible();
  const inviteLink = await linkInput.inputValue();
  expect(inviteLink).toContain("/join?token=");

  const inviteeContext = await browser.newContext();
  const inviteePage = await inviteeContext.newPage();
  await inviteePage.goto(inviteLink);
  await expect(inviteePage.locator(".login-card")).toBeVisible();
  await inviteePage.getByRole("tab", { name: "创建账号" }).click();
  await inviteePage.getByLabel("显示名称").fill("被邀请用户");
  await inviteePage.getByLabel("邮箱").fill(inviteEmail);
  await inviteePage.getByLabel("密码").fill("invite-password-123");
  await inviteePage.getByRole("button", { name: "注册并进入工作台" }).click();

  await expect(inviteePage).toHaveURL(/\/today$/, { timeout: 15000 });
  await expect(inviteePage.locator(".project-switch")).toContainText(projectName);
  await expect(inviteePage.locator(".profile-copy small")).toHaveText("仅查看");
  await ownerContext.close();
  await inviteeContext.close();
});
