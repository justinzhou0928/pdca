# PDCA 任务台

自托管、中文优先的 PDCA 任务管理工具。业务边界是项目：项目可以私有，也可以按邮箱邀请成员共享；角色为 owner/editor/viewer。数据保存在 PostgreSQL，项目隔离由数据库行级安全（RLS）强制。

## 技术栈

- Node.js 22+ + TypeScript strict
- npm workspaces（`apps/server`、`apps/web`、`packages/shared`）
- 后端：Hono + Drizzle ORM + PostgreSQL 18 + pg + Zod
- 认证：Casdoor OIDC 统一身份；Better Auth 只负责会话；不提供本地账号、本地密码或管理员预置；会话闲置 12 小时过期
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
├── tsconfig.json                # e2e 与 Playwright 配置的类型检查
├── tsconfig.base.json           # 各 workspace 共用的编译选项
├── e2e/
│   ├── core.spec.ts              # 业务主链路用例
│   ├── mock-idp.mjs              # e2e 专用 OIDC mock，自动授权
│   └── start-server.mjs          # e2e 起测试库服务
├── apps/server/
│   ├── scripts/cleanup-test-db.mjs
│   └── src/
│       ├── auth.ts               # Better Auth 会话 + Casdoor OIDC
│       ├── db/pg/                # schema、RLS 迁移、连接池
│       ├── services/             # 业务规则（含项目、平台元数据）
│       ├── routes/               # 业务、项目、平台管理接口
│       └── test/                 # PG 测试辅助与 RLS 测试
├── apps/web/                     # React 前端（登录、事项、检查）
│   └── src/
│       ├── pages/                # Today / Items / ItemDetail / Weekly / Actions / Admin / Login
│       ├── components/           # 项目切换、表单、执行记录、方案树、检查抽屉、操作者等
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
# Casdoor OIDC；回调地址登记为 https://<DOMAIN>/api/auth/callback/casdoor
CASDOOR_URL=https://casdoor.example.com
CASDOOR_CLIENT_ID=...
CASDOOR_CLIENT_SECRET=...
```

2. 在实例上创建两个非超级用户角色（一次性，DBA 执行）：

```sql
CREATE ROLE pdca_app LOGIN;              -- 业务角色，受 RLS 约束
CREATE ROLE pdca_auth LOGIN BYPASSRLS;   -- 身份与项目成员边界角色
```

3. 安装依赖并初始化：

```bash
npm install
npm run db:migrate                 # 用 owner 连接串建表与 RLS
npm run dev                        # 同时启动 API（3000）与前端（5173）
```

4. 打开 `http://127.0.0.1:5173`，点“使用 Casdoor 登录”。账号由 Casdoor 统一管理，首次登录自动创建一个私有项目。

## 质量门禁

```bash
npm run typecheck
npm test                # 使用 APP_DATABASE_URL_TEST，跑 PG 测试库
npm run verify          # 类型检查 + 覆盖率 + 构建 + 护栏
npm run db:cleanup:test # 清空 pdca_test 测试数据，保留 schema 与迁移记录
npm run test:e2e        # 需要本机 Chrome，自动起 3000/5173
npm run build
npm run guard
```

## 数据库与外部数据集成

- 迁移与导入用 owner 连接串；应用运行时用 `pdca_app`，它是非超级用户，RLS 才会生效。
- 身份与项目边界（`auth`、`app.projects/project_members`）由 `pdca_auth`（BYPASSRLS）独占；`pdca_app` 在 `auth` 下只有 `auth.user` 的最小权限，读不到会话与凭据表。
- 迁移为手写 SQL，放在 `apps/server/src/db/pg/migrations`；执行：`npm run db:migrate`。
- Schema 边界：`auth` 归身份核心（user / session / account / verification）；`app` 归项目与业务（projects / project_members / items / plan_nodes / logs / reviews / actions）。业务 `project_id` 指向 `app.projects.id`，删除规则 `RESTRICT`。
- 不启用 Better Auth 的 organization 插件；项目成员和邀请由 `app.projects/project_members` 与业务服务维护。
- 迁移账本在 `app._migrations`，不再使用 `drizzle` schema；`migrate-cli` 会自动搬迁旧账本。
- 连接串统一带 `options=-c timezone=Asia/Shanghai`；应用不再在代码里单独设时区，数据库默认时区只用于方便手工查表。
- 全库备份与数据同步由外部 Flink / DataX 管道负责，本项目不内置备份脚本和定时任务。
- 也可以调用 `GET /api/export` 导出当前项目的 JSON。
- 不要把应用配置成 owner 连接，超级用户会绕过 RLS。

## 安全边界

- Casdoor 统一身份，站内自助注册与账号维护均关闭。
- 业务表全部带 `project_id`，RLS 强制隔离；每个请求在事务里设置 `app.project_id` 与 `app.user_id`。
- 项目角色 owner/editor/viewer 由应用校验；平台角色不会自动跨项目读取业务数据。
- 默认只监听 `127.0.0.1`。公网部署必须在反向代理层加 HTTPS 与访问控制，并设置 `secure` 会话 Cookie。
- 应用不保存、不校验站内密码；用户与角色全部由 Casdoor 管理。

## 监控

- `GET /api/health` 免登录，执行一次 `select current_database()` 后返回 `{ status, time, database }`，数据库异常时返回非 200。
- 推荐 Uptime Kuma 用 HTTP(s) 监控抓 `/api/health`；服务只能出网、Kuma 抓不到时，才配置 `KUMA_PUSH_URL` 使用推送心跳。
- 完整配置与取舍见 `docs/DEPLOY.md` 第 14 节。

## 质量护栏

`npm run verify` 一次跑完类型检查、服务层覆盖率、构建与护栏检查；数据库测试与 e2e 分别由 `npm test`、`npm run test:e2e` 执行。

- 覆盖率：`apps/server/src/services/**` 行/语句/函数 ≥ 90%，分支 ≥ 80%。
- 文件行数：`apps/*/src`、`packages/*/src` 下单文件 ≤ 400 行（不含测试）。
- 重复率：jscpd 阈值 1.3%。
- 迁移账本：SQL 文件名、序号与 `meta/_journal.json` 必须一一对应。

## 当前实现范围

已实现：

- 项目：私有/共享、按邮箱邀请成员、owner/editor/viewer 权限，首次登录自动创建私有项目
- 项目切换器在侧栏顶部；项目设置从切换器进入，用户菜单留在右上角
- 事项创建、列表、详情、编辑（标题/整体完成标准/优先级/截止/标签）、开始、归档、恢复
- 页面头部新建（桌面：今日 / 全部 / 改进 / 周回顾页头右侧，快捷键 N；移动端底部中央 +）；默认只填标题，其余字段折叠到“更多设置”
- 执行记录新增、编辑、删除；列表只读，点行直接打开完整详情，在详情页记录或编辑
- 详情页左侧是 P「方案」分支树（节点 ▸ 方案）与 A 改进项，右侧是 D 执行记录（新增输入置顶）；C 检查在右侧抽屉，先对照整体完成标准与方案进度再提交
- 方案树：节点是主标题（完成态由子方案推导，点节点复选框=批量开关），方案逐条勾选；增删改与勾选仅在计划中/执行中可用，完成或归档后封存
- 完成事件自动留痕：完成方案、节点全部方案完成、批量完成节点，在同一事务写入带「节点」标记的执行记录；增删/改标题/取消勾选不留痕；自动记录不可编辑删除，列表支持 全部/手动/节点 筛选
- 执行记录、检查、改进项都记录操作者；共享项目里能看到是谁写的，历史记录回填为项目 owner
- 检查：达成与未达成共用同一模板，都填实际结果，可选经验/下一步；达成转为完成，未达成保持执行中
- 今日总览（逾期/待检查/未排期/今日到期/执行中，去重展示）、阶段筛选列表、任务四段循环详情、周回顾页
- 全部事项回看（阶段筛选、优先级/标签/时间、排序、归档）
- 改进项池与一键转为新事项；达成检查也可沉淀经验/下一步
- 周回顾支持上一周/下一周切换，并汇总需要收口的事项与待转化改进项
- 项目级 RLS 隔离、分页列表；共享项目只对指定成员可见
- Casdoor 角色映射：`pdca_admin` → `admin`，其余 → `user`；同时具备两种角色时取管理员
- 平台管理（`/admin`）：仅管理员可见，查看用户/项目元数据、归档/恢复、转让 owner，并记录操作审计；不读取业务正文

待实现：

- 告警通道接入（Kuma 已提供健康检查与可选推送心跳）；备份与同步由外部 Flink / DataX 负责
- JSON 导入、PWA、通知、Docker（可选）

## 常见问题

**登录提示账号不存在**：先在 Casdoor 创建账号并确认邮箱与本地用户一致；首次登录会自动创建本地用户与私有项目。

**换了账号后看不到数据**：每个项目独立隔离；共享项目需要项目所有者按邮箱邀请，RLS 是预期行为。

**RLS 看起来没生效**：检查 `APP_DATABASE_URL` 是否误用了 owner 连接。超级用户会绕过行级安全。

**端口被占用**：先结束占用进程再启动。

```powershell
Get-NetTCPConnection -LocalPort 3000 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

**端到端测试**：需要本机 Chrome；`npm run test:e2e` 会使用 `APP_DATABASE_URL_TEST` 并在结束后释放端口。
