# PDCA 任务台

自托管、中文优先的 PDCA 任务管理工具。当前可用的是每个账号一个个人空间；团队空间的数据模型已预留，团队界面与邀请流程尚未实现。数据保存在 PostgreSQL，租户隔离由数据库行级安全（RLS）强制。

## 技术栈

- Node.js 22+ + TypeScript strict
- npm workspaces（`apps/server`、`apps/web`、`packages/shared`）
- 后端：Hono + Drizzle ORM + PostgreSQL 18 + pg + Zod
- 认证：Better Auth（邮箱密码、会话、admin 插件）
- 前端：Vite + React + TanStack Query + React Router + dayjs
- 测试：Vitest（service 单测 + Hono 集成测试，跑在 PG 测试库）+ Playwright（端到端）

## 目录

```
pdca/
├── AGENT.md
├── README.md
├── playwright.config.ts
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
│       ├── routes/admin.ts       # 管理员删除账号接口
│       ├── services/user-admin-service.ts  # 删除预览与事务清理
│       ├── db/pg/                # schema、RLS 迁移、连接池
│       ├── services/             # 业务规则（异步）
│       ├── routes/
│       └── test/                 # PG 测试辅助与 RLS 测试
├── apps/web/                     # React 前端（登录、任务、复盘、账号管理）
└── packages/shared/              # 跨端类型
```

## 快速开始

1. 准备 `.env.local`（仓库根目录，已加入 gitignore）：

```
DATABASE_URL=postgresql://owner:password@host:5432/pdca
DATABASE_URL_TEST=postgresql://owner:password@host:5432/pdca_test
APP_DATABASE_URL=postgresql://pdca_app:password@host:5432/pdca
APP_DATABASE_URL_TEST=postgresql://pdca_app:password@host:5432/pdca_test
BETTER_AUTH_SECRET=...
BETTER_AUTH_URL=http://127.0.0.1:3000
BOOTSTRAP_ADMIN_EMAIL=you@example.com
BOOTSTRAP_ADMIN_PASSWORD=...
```

2. 安装依赖并初始化：

```bash
npm install
npm run db:migrate                 # 用 owner 连接串建表与 RLS
npm run db:bootstrap-admin         # 创建首个管理员与个人空间
npm run dev                        # 同时启动 API（3000）与前端（5173）
```

3. 打开 `http://127.0.0.1:5173`，用管理员账号登录。账号由管理员在“账号”页创建，不支持自助注册。

## 质量门禁

```bash
npm run typecheck
npm test                # 使用 APP_DATABASE_URL_TEST，跑 PG 测试库
npm run db:cleanup:test # 清空 pdca_test 测试数据，保留 schema 与迁移记录
npm run test:e2e        # 需要本机 Chrome，自动起 3000/5173
npm run build
```

## 数据库与备份

- 迁移与导入用 owner 连接串；应用运行时用 `pdca_app`，它是非超级用户，RLS 才会生效。
- 迁移为手写 SQL，放在 `apps/server/src/db/pg/migrations`；执行：`npm run db:migrate`。
- Schema 边界：`auth` 归 Better Auth 身份核心（user / session / account / verification）；`tenancy` 归租户边界（organization / member / invitation）；`app` 归业务（items / logs / reviews / actions）。业务 `tenant_id` 指向 `tenancy.organization.id`，删除规则 `RESTRICT`。
- 迁移账本在 `app._migrations`，不再使用 `drizzle` schema；`migrate-cli` 会自动搬迁旧账本。
- 连接串统一带 `options=-c timezone=Asia/Shanghai`；应用不再在代码里单独设时区，数据库默认时区只用于方便手工查表。
- 备份使用 PostgreSQL 标准工具：

```bash
pg_dump "$DATABASE_URL" > pdca-backup.sql
```

- 也可以调用 `GET /api/export` 导出当前租户的 JSON。
- 不要把应用配置成 owner 连接，超级用户会绕过 RLS。

## 安全边界

- 自助注册关闭，账号只能由管理员创建。
- 业务表全部带 `tenant_id`，RLS 强制隔离；每个请求在事务里设置 `app.tenant_id` 与 `app.is_platform_admin`。
- 平台管理员可跨租户查看；团队 owner / admin / member 的数据模型已存在，团队界面属于第二阶段。
- 默认只监听 `127.0.0.1`。公网部署必须在反向代理层加 HTTPS 与访问控制，并设置 `secure` 会话 Cookie。
- 密码只经 Better Auth 的哈希流程，不落明文。

## 当前实现范围

已实现：

- 多用户与个人空间，登录、登出、管理员创建账号
- 管理员禁用/启用账号、重置密码并撤销旧会话；删除有数据的个人空间时，需输入邮箱二次确认后强制清空
- 事项创建、列表、详情、更新、开始、归档、恢复
- 执行记录新增与列表
- 复盘：达成 → done；未达成必须选继续 / 顺延 / 放弃
- 今日看板、右侧闭环栏、周复盘页
- 全部事项回看（搜索、状态、时间、归档）
- 改进项池与一键转为新事项
- RLS 隔离、平台管理员跨租户读取

待实现：

- 团队租户、邀请与成员管理（第二阶段）
- 登录限流、审计日志、部署加固（第三阶段）
- JSON 导入、PWA、通知、Docker（可选）

## 常见问题

**登录提示账号不存在**：确认已运行 `npm run db:bootstrap-admin`，或让管理员在“账号”页创建。系统不开放自助注册。

**换了账号后看不到数据**：每个账号默认进入自己的个人空间，数据互不可见，这是 RLS 的预期行为。

**RLS 看起来没生效**：检查 `APP_DATABASE_URL` 是否误用了 owner 连接。超级用户会绕过行级安全。

**端口被占用**：先结束占用进程再启动。

```powershell
Get-NetTCPConnection -LocalPort 3000 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

**端到端测试**：需要本机 Chrome；`npm run test:e2e` 会使用 `APP_DATABASE_URL_TEST` 并在结束后释放端口。
