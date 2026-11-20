# PDCA 个人任务管理工具 — Agent 项目规格

## 0. 目标变更（2026-11-19，优先级最高）

项目从单用户 SQLite 改为多用户 PostgreSQL。以下决策覆盖第 1、2 节里的旧描述：

- 形态：个人空间 + 团队空间（团队界面与邀请流程属于第二阶段）；每个用户自动拥有个人空间。
- 租户模型：直接使用 Better Auth organization 插件（organization / member / invitation），不再维护自建 tenants / tenant_members 表。
- 隔离：所有业务表带 `tenant_id`，用 PostgreSQL RLS 强制隔离；每个请求设置 `app.tenant_id` 与 `app.user_id`。
- 认证：Better Auth（邮箱密码、会话、admin 插件）；关闭自助注册，账号由平台管理员创建。
- 权限：平台管理员可跨租户查看；团队内 owner / admin / member 三级。
- 数据库角色：迁移用 owner（`pdca`），应用必须用非超级用户 `pdca_app`；超级用户会绕过 RLS。
- Schema 边界：`auth` 归 Better Auth 身份核心（user / session / account / verification）；`tenancy` 归领域租户边界（organization / member / invitation，由 organization 插件操作）；`app` 存业务（items / logs / reviews / actions）。业务表 `tenant_id` 指向 `tenancy.organization.id`，删除规则为 `RESTRICT`，认证层不能级联删除业务数据。
- 迁移账本放在 `app._migrations`，正式库不保留 `drizzle` vendor schema；`migrate-cli` 会自动搬迁旧账本。
- 数据：SQLite 数据已迁移到首个管理员的个人空间；旧库与迁移备份已清理，当前唯一数据源是 PostgreSQL。
- 阶段：1) PG + 认证 + 个人空间 + RLS + 迁移；2) 团队租户与邀请；3) 限流、审计、部署加固。
- SQLite 回滚路径已退役；回滚依赖 PostgreSQL 备份。

## 1. 项目目标与非目标

### 目标

构建一个自托管、多用户个人空间优先、中文优先的 PDCA 任务管理工具；团队空间作为第二阶段能力，用 PDCA 闭环管理日常任务：

- Plan：定义事项、预期结果、截止时间
- Do：记录执行流水
- Check：复盘是否达成、偏差和原因
- Act：沉淀改进项，可转为下一轮计划

### 非目标

不实现：计费、复杂权限矩阵、复杂报表、拖拽看板、消息推送、移动端原生 App、微服务、GraphQL、tRPC。

## 2. 技术栈与约束

- Node.js 22 及以上（PG 驱动为纯 JS）
- TypeScript strict 模式
- npm workspaces
- 后端：Hono
- 数据库：PostgreSQL 18 + Drizzle ORM（pg）+ pg 驱动
- 校验：Zod，配合 `@hono/zod-validator`
- 前端：Vite + React + TypeScript
- 请求管理：TanStack Query
- 路由：React Router
- 日期：dayjs
- 测试：Vitest
- 开发运行：tsx
- 包管理：npm
- 数据库连接：`DATABASE_URL`（owner）与 `APP_DATABASE_URL`（应用），见 `.env.local`
- 服务端口默认：`3000`，通过 `PORT` 覆盖

约束：

- 所有 API 入参必须 Zod 校验。
- 业务规则必须在 service 层。
- 不使用 `any`。
- 日期在数据库中存 `timestamptz`；API 仍返回 Unix 毫秒整数，展示层负责格式化。
- 连接串统一带 `options=-c timezone=Asia/Shanghai`；会话时区由连接参数决定，应用代码不再硬编码。数据库默认时区也设为上海，只用于方便手工查表。
- 默认只绑定 `127.0.0.1`；公网部署必须由反向代理加 HTTPS 与访问控制。

## 3. 领域模型与规则

### 3.1 PDCA 映射

- Item：Plan 的载体，包含标题、预期结果、状态、截止时间、优先级、标签。
- Log：Do 的执行流水。
- Review：Check 的复盘记录。
- Action：Act 的改进项，可转换为新的 Item。

### 3.2 数据表

#### items

| 字段 | 类型 | 说明 |
|---|---|---|
| id | integer PK autoincrement | 主键 |
| title | text not null | 任务标题 |
| goal | text nullable | 预期结果或验收标准 |
| status | text not null default 'plan' | plan / doing / done |
| priority | integer not null default 2 | 1 高，2 中，3 低 |
| dueAt | timestamptz nullable | 截止时间 |
| tags | text json string[] not null default [] | 标签 |
| createdAt | timestamptz not null | 创建时间 |
| updatedAt | timestamptz not null | 更新时间 |
| archivedAt | timestamptz nullable | 归档时间，非空表示已归档 |

#### logs

| 字段 | 类型 | 说明 |
|---|---|---|
| id | integer PK | 主键 |
| itemId | integer FK items.id not null | 所属事项 |
| content | text not null | 执行记录 |
| minutes | integer nullable | 花费分钟数 |
| createdAt | timestamptz not null | 记录时间 |

#### reviews

| 字段 | 类型 | 说明 |
|---|---|---|
| id | integer PK | 主键 |
| itemId | integer FK items.id not null | 所属事项 |
| achieved | integer boolean not null | 是否达成 |
| gap | text nullable | 偏差描述 |
| reason | text nullable | 原因分析 |
| nextAction | text nullable | 下一步建议 |
| outcome | text nullable | 未达成的处置：carryOver / continue / abandon |
| createdAt | timestamptz not null | 复盘时间 |

#### actions

| 字段 | 类型 | 说明 |
|---|---|---|
| id | integer PK | 主键 |
| reviewId | integer FK reviews.id not null | 来源复盘 |
| content | text not null | 改进项内容 |
| convertedToItemId | integer FK items.id nullable | 转为新事项后的 ID |
| createdAt | timestamptz not null | 创建时间 |

### 3.3 状态流转

合法流转：

- `plan -> doing`：开始执行
- `doing -> done`：复盘达成
- `doing -> doing`：复盘未达成且选择 `continue`，更新截止时间
- `doing -> 已归档`：归档；或复盘未达成选择 `abandon`，或选择 `carryOver`（同时生成下一轮 plan 事项）
- `checking` 已废弃，不再作为持久状态

禁止：

- 不允许跳过复盘直接 `doing -> done`
- 不允许对已归档事项写日志、复盘或编辑
- 不允许在 `plan` 状态写日志或复盘
- 不允许 `done` 状态再写日志、复盘、编辑或归档

### 3.4 闭环规则

创建复盘时：

- 若 `achieved = true`，事项状态置为 `done`，不记录 `outcome`
- 若 `achieved = false`，必须同时选择 `outcome`，不允许默默地回到 `doing`：
  - `continue`：更新 `dueAt`，保持 `doing`
  - `carryOver`：生成 1-5 条 `plan` 事项（`carriedFromItemId` 指向原事项），原事项归档
  - `abandon`：原事项归档，状态不变
- 若 `achieved = false`，要求 `gap` 或 `reason` 至少填写一个
- `nextAction` 非空时，同时创建一条 action

改进项转换：

- 只有 `convertedToItemId` 为空的 action 可以转换
- 转换后创建新 item，状态为 `plan`，标题使用 action.content
- 转换后写回 `convertedToItemId`

### 3.5 状态操作矩阵（服务层强制）

| 状态 | 写日志 | 复盘 | 开始 | 归档 | 恢复 | 编辑 |
|---|---|---|---|---|---|---|
| plan | 否 | 否 | 是 | 是 | 否 | 是 |
| doing | 是 | 是 | 否 | 是 | 否 | 是 |
| done | 否 | 否 | 否 | 否 | 否 | 否 |
| 已归档（任意状态） | 否 | 否 | 否 | 否 | 是 | 否 |

- 日志只在 `doing` 状态可写：`plan` 要求先开始执行，`done` 视为封存。
- `done` 是终态，不可编辑、不可归档；归档可以恢复，恢复后回到归档前的状态。
- 未达成必须在同一次复盘里选择去向：`continue` / `carryOver` / `abandon`，不存在隐式回退到 `doing`。
- `carryOver` 只发生在复盘提交时：1-5 条 `plan` 事项，继承标签与优先级，原事项归档。
- 所有禁止动作在 service 层抛错，路由不重复判断。

## 4. API 约定

统一前缀：`/api`

成功响应：直接返回 JSON 数据。
错误响应：`{ "error": { "code": "STRING_CODE", "message": "可读信息" } }`

### 事项

- `GET /api/items?status=&tag=&due=today&includeArchived=false`
- `POST /api/items`：创建事项
- `GET /api/items/:id`：详情，包含 logs、reviews、actions
- `PATCH /api/items/:id`：更新标题、目标、优先级、截止时间、标签
- `POST /api/items/:id/start`：plan -> doing
- `POST /api/items/:id/archive`：归档
- `POST /api/items/:id/restore`：恢复归档，回到归档前状态
- `POST /api/items/:id/logs`：新增执行记录
- `GET /api/items/:id/logs`：执行记录列表
- `POST /api/items/:id/reviews`：提交复盘。达成时直接置 `done`；未达成时必须在同一请求里带 `outcome`（`continue` / `carryOver` / `abandon`），`continue` 和 `carryOver` 必须给未来 `dueAt`，`carryOver` 必须给 1-5 条 `tasks`。可同时创建 action

### 改进项

- `GET /api/actions?filter=open|converted|all`：改进项池，带来源事项标题
- `POST /api/actions/:id/convert`：转为状态 `plan` 的新事项；只能转换一次，重复转换返回 409
- 改进项只由复盘的 `nextAction` 生成，不单独提供创建接口

### 看板

- `GET /api/dashboard/today`：返回逾期、今日到期、进行中三组（今日到期与逾期都只统计 `plan` 状态，避免与进行中重复）
- `GET /api/dashboard/closure`：本周闭环摘要，含新增计划数、执行记录数、复盘数、达成数与待收口、未转化改进项
- `GET /api/dashboard/weekly?week=YYYY-Www`：返回本周复盘明细、达成率、未转化改进项数

### 数据

- `GET /api/export`：导出全部数据为 JSON
- `GET /api/health`：健康检查

## 5. 前端页面与交互

### MVP 页面

1. **Today 页面**
   - 逾期、今日到期、进行中三个分组，外加顶部三格数字条
   - 右侧闭环栏：本周新增计划、执行记录、复盘、达成率，待收口清单与未转化改进项
   - 快速创建事项
   - 事项可开始执行、写日志、提交复盘

2. **事项详情页**
   - 展示标题、目标、状态、截止时间、标签
   - 执行记录时间线
   - 复盘历史
   - 关联改进项
   - 复盘表单见下方第 3 节

3. **复盘表单**
   - 达成时只保留“是否达成”与提交按钮，不展示偏差、原因、下一步
   - 未达成时才出现偏差、原因、下一步，并必须追加“处置”（继续 / 顺延 / 放弃），顺延与继续要选新的截止时间
   - 顺延可拆成最多 5 条任务，标题与预期结果预填
   - 未达成时，偏差和原因至少填一个
   - 按钮统一叫“提交”，提交后按处置结果刷新事项状态，不存在隐式回退到进行中

### 回看与改进项页面

4. **全部事项页**：搜索标题与预期结果，按状态、时间筛选，按最近改动月份分组，可查看已归档
5. **改进项页**：待转化 / 已转化两个视图，一键转为新事项并回链来源
6. **Weekly 页面**：本周复盘明细、达成率、未转化改进项入口

交互要求：

- 使用 TanStack Query 管理请求和缓存失效
- 表单错误就近展示
- 空状态有明确引导
- 中文界面

## 6. 目录结构

    pdca/
    ├── AGENT.md
    ├── README.md
    ├── package.json / package-lock.json
    ├── playwright.config.ts
    ├── tsconfig.json / tsconfig.base.json
    ├── .agent/skills/pdca-app-builder/SKILL.md
    ├── e2e/
    │   ├── core.spec.ts
    │   └── global-setup.ts
    ├── apps/
    │   ├── server/
    │   │   ├── package.json
    │   │   ├── scripts/{cleanup-test-db,copy-migrations}.mjs
    │   │   └── src/
    │   │       ├── index.ts / app.ts / auth.ts / bootstrap-admin.ts
    │   │       ├── db/pg/{schema,auth-schema,client,migrate-cli}.ts + migrations/
    │   │       ├── routes/{items,logs,reviews,actions,dashboard,data,admin}.ts
    │   │       ├── services/{item,review,action,dashboard,closure,weekly,export,user-admin}-service.ts
    │   │       ├── lib/{errors,validation,http,dto,session,env}.ts
    │   │       └── test/{helpers,boundaries,rls}.ts
    │   └── web/
    │       ├── package.json / vite.config.ts / index.html
    │       └── src/
    │           ├── main.tsx / App.tsx / index.css
    │           ├── api/{client,auth}.ts
    │           ├── lib/{format,labels}.ts
    │           ├── components/{ItemCard,ItemGroup,CreateItemForm,LogForm,ReviewForm,ClosureRail}.tsx
    │           └── pages/{TodayPage,ItemDetailPage,ItemsPage,ActionsPage,WeeklyPage,LoginPage,AdminUsersPage}.tsx
    └── packages/
        └── shared/
            ├── package.json
            └── src/{types,index}.ts

## 7. 实现阶段与验收

### 阶段 0：脚手架

实现：

- npm workspaces 根配置
- server、web、shared 三个包
- TypeScript strict、Vitest、基础脚本
- Hono `/api/health`
- Vite React 空页面
- Drizzle ORM 接入和空迁移流程

验收：

- `npm install` 成功
- `npm run typecheck` 通过
- `npm run build` 通过
- server 启动后 `/api/health` 返回 200

### 阶段 1：MVP

实现：

- 四张表及迁移
- Item 创建、列表、详情、更新、开始、归档
- Log 新增和列表
- Review 提交及状态流转
- Today 看板 API
- 前端 Today 页、事项详情页、复盘表单
- 状态流转和复盘闭环单测
- API 集成测试

验收：

- 能创建事项并出现在 Today
- 能开始执行并写日志
- 能提交复盘；达成后变 done，未达成必须选择继续 / 顺延 / 放弃
- 未达成且 gap/reason 都为空时返回 400
- 归档事项不能再写日志或复盘
- `npm run typecheck`、`npm test`、`npm run build` 全部通过

### 阶段 2：改进项与周复盘

已实现：

- 改进项池（open / converted / all）与来源回链
- 改进项转为新事项，幂等校验
- 未达成后顺延到下一轮：预填、可拆条、原事项归档
- 全部事项回看页（搜索、状态、时间、归档）
- 周复盘：本周复盘明细、达成率、未转化改进项

验收：

- 复盘可生成改进项
- 改进项只能转换一次
- 转换后生成 plan 状态新事项
- 周看板统计与复盘数据一致

### 阶段 3：可选增强

仅在用户明确要求时实现：

- JSON 导入
- PWA
- 简单通知 webhook
- 完成率趋势图
- Dockerfile 和 docker-compose

## 8. 质量门禁

每轮必须运行：

- `npm run typecheck`
- `npm test`
- `npm run test:e2e`（需要本机 Chrome）
- `npm run build`

开发时可用：

- `npm run dev -w apps/server`
- `npm run dev -w apps/web`
- PG 迁移为手写 SQL，放在 `apps/server/src/db/pg/migrations`；运行时仍用 `drizzle-orm`，只停用 `drizzle-kit` 生成；账本在 `app._migrations`
- `npm run db:migrate -w apps/server`

测试要求：

- service 层覆盖：状态流转、复盘闭环、改进项转换
- API 层使用 Hono `app.request` 做集成测试
- 至少覆盖成功路径和三个关键失败路径

## 9. 部署与数据安全

- PostgreSQL 18，连接串在 `.env.local`；应用必须用非超级用户 `pdca_app`，owner 仅用于迁移与运维
- 迁移通过 `npm run db:migrate` 执行，不在应用启动时自动跑 DDL
- 提供 `GET /api/export` 导出当前租户的 JSON
- 备份使用 `pg_dump`
- 默认监听 `127.0.0.1`，公网必须反向代理 + HTTPS + 访问控制
- 不提交 `.env.local` 到 Git

## 10. 给 Agent 的工作方式

1. 先读本文件，再读 `.agent/skills/pdca-app-builder/SKILL.md`。
2. 先输出“已有 / 缺失 / 风险”清单。
3. 只实现用户指定阶段的最小纵向切片。
4. 每完成一个切片，运行质量门禁。
5. 用 PDCA 模板汇报。
6. 不擅自进入下一阶段。
7. 发现规格冲突时，以本文件为准并记录假设。

## 11. 完成定义

一个功能算完成，必须同时满足：

- 数据表和迁移已更新
- service 层规则已实现
- API 已接入 Zod 校验
- 前端可用或明确说明本轮不涉及前端
- 测试通过
- 类型检查和构建通过
- README 或本文件已补充必要说明
