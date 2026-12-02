# PDCA 任务台

自托管、中文优先的个人 PDCA 任务管理工具。每个账号一个个人空间，不提供团队、邀请或成员角色。数据保存在 PostgreSQL，空间隔离由数据库行级安全（RLS）强制。

## 技术栈

- Node.js 22+ + TypeScript strict
- npm workspaces（`apps/server`、`apps/web`、`packages/shared`）
- 后端：Hono + Drizzle ORM + PostgreSQL 18 + pg + Zod
- 认证：Better Auth（邮箱密码、会话、admin 插件）；会话闲置 12 小时过期，活跃期间自动续期
- 前端：Vite + React 18 + React Router + TanStack Query + Ant Design 5 + ECharts 6（按需引入柱图）+ dayjs
- 测试：Vitest（service 单测 + Hono 集成测试，跑在 PG 测试库）+ Playwright（端到端）

## 目录

```
pdca/
├── AGENT.md                   # 项目规格（唯一规格来源）
├── README.md
├── docs/DEPLOY.md             # 部署手册（Linux + systemd + nginx）
├── playwright.config.ts
├── scripts/guard.mjs            # 质量护栏（行数/重复率/迁移账本）
├── .gitea/workflows/verify.yml  # CI
├── tsconfig.json                # e2e 与 Playwright 配置的类型检查
├── tsconfig.base.json           # 各 workspace 共用的编译选项
├── e2e/
│   ├── core.spec.ts              # 业务与账号管理用例
│   └── global-setup.ts           # E2E 前创建测试管理员
├── apps/server/
│   ├── scripts/cleanup-test-db.mjs
│   └── src/
│       ├── auth.ts               # Better Auth 配置
│       ├── bootstrap-admin.ts    # 首个管理员与个人空间
│       ├── routes/admin.ts       # 管理员账号维护接口（创建/禁用/重置/删除）
│       ├── services/user-admin-service.ts  # 删除预览与事务清理
│       ├── db/pg/                # schema、RLS 迁移、连接池
│       ├── services/             # 业务规则（item / log 分开）
│       ├── routes/
│       └── test/                 # PG 测试辅助与 RLS 测试
├── apps/web/                     # React 前端（登录、事项、检查、账号管理）
│   └── src/
│       ├── pages/                # Today / Items / ItemDetail / Weekly / Actions / Admin / Login
│       ├── components/           # 抽屉、表单、执行记录、检查、导航等
│       └── theme.tsx             # Ant Design token（indigo、紧凑密度、暗色）
└── packages/shared/              # 跨端类型
```

## 快速开始

1. 准备 `.env.local`（仓库根目录，已加入 gitignore）：

```
DATABASE_URL=postgresql://owner:password@host:5432/pdca
DATABASE_URL_TEST=postgresql://owner:password@host:5432/pdca_test
APP_DATABASE_URL=postgresql://pdca_app:password@host:5432/pdca
APP_DATABASE_URL_TEST=postgresql://pdca_app:password@host:5432/pdca_test
AUTH_DATABASE_URL=postgresql://pdca_auth:password@host:5432/pdca
AUTH_DATABASE_URL_TEST=postgresql://pdca_auth:password@host:5432/pdca_test
BETTER_AUTH_SECRET=...
BETTER_AUTH_URL=http://127.0.0.1:3000
BOOTSTRAP_ADMIN_EMAIL=you@example.com
BOOTSTRAP_ADMIN_PASSWORD=...
```

2. 在实例上创建两个非超级用户角色（一次性，DBA 执行）：

```sql
CREATE ROLE pdca_app LOGIN;              -- 业务角色，受 RLS 约束
CREATE ROLE pdca_auth LOGIN BYPASSRLS;   -- 身份与租户边界角色，仅 Better Auth 使用
```

3. 安装依赖并初始化：

```bash
npm install
npm run db:migrate                 # 用 owner 连接串建表与 RLS
npm run db:bootstrap-admin         # 创建首个管理员与个人空间
npm run dev                        # 同时启动 API（3000）与前端（5173）
```

4. 打开 `http://127.0.0.1:5173`，用管理员账号登录。账号由管理员在“账号管理”页创建，不支持自助注册。

## 质量门禁

```bash
npm run typecheck
npm test                # 使用 APP_DATABASE_URL_TEST，跑 PG 测试库
npm run db:cleanup:test # 清空 pdca_test 测试数据，保留 schema 与迁移记录
npm run test:e2e        # 需要本机 Chrome，自动起 3000/5173
npm run build
```

## 数据库与外部数据集成

- 迁移与导入用 owner 连接串；应用运行时用 `pdca_app`，它是非超级用户，RLS 才会生效。
- 身份与租户边界（`auth`、`tenancy`）由 `pdca_auth`（BYPASSRLS）独占；`pdca_app` 在 `auth` 下只有 `auth.user` 的最小权限，读不到会话与凭据表。
- 迁移为手写 SQL，放在 `apps/server/src/db/pg/migrations`；执行：`npm run db:migrate`。
- Schema 边界：`auth` 归 Better Auth 身份核心（user / session / account / verification）；`tenancy` 归空间边界（organization / member）；`app` 归业务（items / logs / reviews / actions / admin_audit_events）。业务 `tenant_id` 指向 `tenancy.organization.id`，删除规则 `RESTRICT`。
- 不启用 Better Auth 的 organization 插件，邀请流程不存在；`organization` / `member` 由领域代码直接读写。
- 迁移账本在 `app._migrations`，不再使用 `drizzle` schema；`migrate-cli` 会自动搬迁旧账本。
- 连接串统一带 `options=-c timezone=Asia/Shanghai`；应用不再在代码里单独设时区，数据库默认时区只用于方便手工查表。
- 全库备份与数据同步由外部 Flink / DataX 管道负责，本项目不内置备份脚本和定时任务。
- 也可以调用 `GET /api/export` 导出当前租户的 JSON。
- 不要把应用配置成 owner 连接，超级用户会绕过 RLS。

## 安全边界

- 自助注册关闭，账号只能由管理员创建。
- 业务表全部带 `tenant_id`，RLS 强制隔离；每个请求在事务里设置 `app.tenant_id` 与 `app.is_platform_admin`。
- 业务请求永远只带自己的空间上下文；平台管理员也不例外，不能浏览他人的事项、记录与检查。
- 跨空间只发生在账号维护：删除账号前统计其数据量并清理，走显式提权路径，不返回业务内容。
- 账号维护写 `app.admin_audit_events`；审计表强制 RLS，仅平台管理员可读写，不记录密码/新密码。
- 默认只监听 `127.0.0.1`。公网部署必须在反向代理层加 HTTPS 与访问控制，并设置 `secure` 会话 Cookie。
- 密码只经 Better Auth 的哈希流程，不落明文。

## 监控

- `GET /api/health` 免登录，执行一次 `select current_database()` 后返回 `{ status, time, database }`，数据库异常时返回非 200。
- 推荐 Uptime Kuma 用 HTTP(s) 监控抓 `/api/health`；服务只能出网、Kuma 抓不到时，才配置 `KUMA_PUSH_URL` 使用推送心跳。
- 完整配置与取舍见 `docs/DEPLOY.md` 第 14 节。

## 质量护栏

`npm run verify` 一次跑完类型检查、服务层覆盖率、构建与护栏检查；CI 还会跑数据库测试与 e2e。

- 覆盖率：`apps/server/src/services/**` 行/语句/函数 ≥ 90%，分支 ≥ 80%。
- 文件行数：`apps/*/src`、`packages/*/src` 下单文件 ≤ 400 行（不含测试）。
- 重复率：jscpd 阈值 1.3%。
- 迁移账本：SQL 文件名、序号与 `meta/_journal.json` 必须一一对应。
- CI：`.gitea/workflows/verify.yml` 在 Postgres service 上跑迁移、单测、构建、护栏与 Playwright；需要仓库配置 Gitea Actions runner。

## 当前实现范围

已实现：

- 账号与个人空间：登录、登出、管理员创建账号
- 管理员禁用/启用账号、重置密码并撤销旧会话；删除有数据的个人空间时，需输入邮箱二次确认后强制清空
- 管理员操作审计：创建、禁用/启用、重置密码、撤销会话、删除账号；账号管理页展示最近 30 条
- 事项创建、列表、详情、编辑（标题/预期结果/优先级/截止/标签）、开始、归档、恢复
- 页面头部新建（桌面：今日 / 全部 / 改进 / 周回顾页头右侧，快捷键 N；移动端底部中央 +）；默认只填标题，其余字段折叠到“更多设置”
- 执行记录新增、编辑、删除；列表只读，点行打开右侧抽屉查看、记录或编辑，完整四段循环在详情页
- 检查：达成必须填写实际结果并转为完成；未达成必须选继续 / 顺延 / 放弃
- 今日总览（逾期/待检查/未排期/今日到期/执行中，去重展示）、阶段筛选列表、任务四段循环详情、周回顾页
- 全部事项回看（阶段筛选、优先级/标签/时间、排序、归档）
- 改进项池与一键转为新事项；达成检查也可沉淀经验/下一步
- 周回顾支持上一周/下一周切换，并汇总需要收口的事项与待转化改进项
- RLS 隔离、分页列表、管理员账号维护（不跨空间浏览）

待实现：

- 告警通道接入（Kuma 已提供健康检查与可选推送心跳）；备份与同步由外部 Flink / DataX 负责；登录限流由 Better Auth 默认策略提供
- JSON 导入、PWA、通知、Docker（可选）

## 常见问题

**登录提示账号不存在**：确认已运行 `npm run db:bootstrap-admin`，或让管理员在“账号管理”页创建。系统不开放自助注册。

**换了账号后看不到数据**：每个账号默认进入自己的个人空间，数据互不可见，这是 RLS 的预期行为。

**RLS 看起来没生效**：检查 `APP_DATABASE_URL` 是否误用了 owner 连接。超级用户会绕过行级安全。

**端口被占用**：先结束占用进程再启动。

```powershell
Get-NetTCPConnection -LocalPort 3000 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

**端到端测试**：需要本机 Chrome；`npm run test:e2e` 会使用 `APP_DATABASE_URL_TEST` 并在结束后释放端口。
