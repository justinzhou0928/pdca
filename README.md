# PDCA 工作台

自托管、中文优先的 PDCA 目标与任务管理工具。

**当前是 v2 实现。** 旧版 `事项 / 方案节点 / 执行记录 / 检查 / 改进项` 模型已整体删除；没有数据、接口或页面兼容层，请使用全新数据库。

## 领域模型

- `Project`：协作与可见性边界，一个项目内可以有多个目标。
- `Objective`：一个完整的 PDCA 循环，有成功标准、可选关键指标、负责人和检查节奏。
- `WorkItem`：普通任务，可多级拆成子任务。
- `CheckIn`：检查记录，包含实际结果、障碍、下一步、决策和当时进度快照。
- `Comment`：人写的进展与讨论。
- `Worklog`：挂在具体任务上的工时。
- `Activity`：业务写入同一事务自动生成的只读系统事件。

不设独立的 `Action` 表：检查中的“下一步”直接创建为带 `origin_check_in_id` 的 WorkItem。

## 技术栈

- Node.js 22+，TypeScript strict，npm workspaces
- 后端：Hono + Drizzle + PostgreSQL 协议 + Zod
- 默认数据库：**PGlite**（应用内置，无需安装）；可选外部 PostgreSQL（设置 `DATABASE_URL`）
- 身份：Better Auth 本地邮箱密码 + 可选 GitHub OAuth
- 前端：React 18 + Vite + React Router + TanStack Query
- 测试：Vitest + Playwright

## 快速开始

不需要安装 PostgreSQL，也不需要 Docker：

```bash
npm install
npm run dev
```

打开 http://127.0.0.1:5173 ，进入「创建账号」注册。首位注册用户自动成为平台管理员。默认数据保存在 `data/pglite`，首次启动自动建表并执行迁移。

### 使用外部 PostgreSQL（可选）

新建一个空数据库，然后设置单连接串：

```bash
# .env.local
DATABASE_URL=postgresql://pdca:数据库密码@127.0.0.1:5432/pdca
```

启动时会自动迁移；需要手动执行时可运行 `npm run db:migrate`。应用只使用一个数据库账号，不再拆分业务/认证角色，也不使用 RLS。

### 旧数据说明

本版本没有 v1 数据兼容层。检测到旧版 `app.items` 表会拒绝启动；旧的本地演示库（无迁移记录）也会被识别并提示删除 `data/pglite` 后重启。

## 数据与项目隔离

- **一个数据库连接、一个应用账号**：登录、成员解析、业务查询共用同一个连接池。
- **隔离由应用代码保证**：每个请求先校验登录与项目成员关系；所有业务查询都带 `projectId`；用 A 项目身份访问 B 项目数据统一按不存在处理。
- **角色能力**：viewer 只读，editor 可写业务数据，owner 额外管理项目与成员；唯一矩阵在 `packages/shared/src/permissions.ts`。
- **数据库约束保留**：外键、唯一约束、CHECK 约束仍负责数据完整性。
- 没有数据库 RLS。新增查询必须经过带 `projectId` 的服务函数；以后如果做成对外多租户 SaaS，再评估加回数据库层隔离。
- PGlite 同一时间只有一个连接，适合单机/小团队/演示；需要高并发、多实例或高可用时，把 `DATABASE_URL` 换成外部 PostgreSQL 即可，表结构与 SQL 不变。

## 账号与邀请

- 首位注册用户自动成为平台管理员并创建自己的私有项目。
- 项目所有者添加成员时会生成**一次性邀请链接**（7 天有效，只保存令牌哈希）。成员登录或注册后打开 `/join?token=...` 接受邀请；邮箱仅用于显示，不再按邮箱自动授予项目权限。
- 当前没有邮件验证和找回密码流程；若对公网开放注册，建议在代理层限制访问或只启用 GitHub OAuth。

## 环境变量

见 [.env.example](.env.example)。可复制为仓库根目录的 `.env`（共享默认）或 `.env.local`（本机覆盖，优先）；进程环境变量优先级最高。常用的有：

- `DATABASE_URL`：可选；不设置则使用内置 PGlite。
- `PDCA_DATA_DIR`：可选；内置数据库目录，默认 `data/pglite`。
- `BETTER_AUTH_SECRET`：生产环境必须设置（至少 32 字节随机串）。
- `BETTER_AUTH_URL`、`EXTRA_TRUSTED_ORIGINS`、`HOST`、`PORT`、`TZ`。
- `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`：可选 GitHub 登录。

## 目录

```text
apps/server/src/
  modules/
    identity/    Better Auth 本地账号 / 可选 GitHub OAuth
    access/      Project、成员、角色、邀请、项目上下文
    objectives/  Objective、CheckIn、指标
    work/        WorkItem、层级、排序、Worklog
    timeline/    Comment、Activity
    insights/    Today、周检查、导出
    platform/    平台管理员：项目/用户元数据、归档、转让、审计
  infra/         DB 连接池、HTTP、错误、验证、Actor
  db/            Drizzle schema 汇总、迁移
apps/web/src/    React 前端（features / components / lib / api）
packages/shared/ 跨端类型、权限矩阵、指标与时间工具
e2e/             Playwright 用例（默认使用独立 PGlite 目录）
docs/            部署说明与方案记录
```

## 验证

```bash
npm run typecheck       # 所有 workspace + e2e 类型
npm run test:coverage   # 纯领域测试 + 覆盖率
npm run build           # shared + server + web
npm run guard           # 文件行数、迁移编号、重复率
npm run verify          # 以上四项
npm run test:e2e        # Playwright；默认 PGlite（data/e2e-pglite），无需外部数据库
```

当前纯单测覆盖指标计算、权限矩阵、任务树组装和 Activity 汇总；完整接口与页面流程由 Playwright 和手工验证覆盖。

## 角色

| 角色 | 范围 |
|---|---|
| owner | 业务写操作 + 项目设置 / 成员管理 |
| editor | 目标、任务、检查、评论、工时等业务写操作 |
| viewer | 只读 |

权限定义在 `packages/shared/src/permissions.ts`；实现与部署细节见 [docs/DEPLOY.md](docs/DEPLOY.md)。
