# PDCA 个人任务台 — 项目规格

本文件是当前实现的唯一规格来源。与 README 冲突时以本文件为准；发现冲突先记录假设，再改文档。

## 1. 产品边界

- 项目是唯一业务边界：项目可私有或共享；私有仅所有者，共享按邮箱邀请指定成员，角色为 owner/editor/viewer。
- 平台管理员只做运维与元数据：用户/项目列表、成员数、归档/转让；不读取事项正文，也不能绕过项目成员关系。
- 不做评审实体：检查提交本身就是确认。达成看实际结果，未达成必须填完去向。
- 单用户回路优先：Plan 定标准，Do 留记录，Check 判达成，Act 沉淀改进项。
- 任务中心 IA：一个事项自带 P→D→C→A 完整循环；阶段是事项列表的筛选维度而非独立页面；改进池是跨任务的外环。

非目标：计费、复杂权限矩阵、复杂报表、拖拽看板、消息推送、移动端原生 App、微服务、GraphQL、tRPC。

## 2. 技术栈

- Node.js 22+，TypeScript strict，npm workspaces
- 后端：Hono + Drizzle ORM（pg 驱动）+ Zod
- 数据库：PostgreSQL 18，`timestamptz` 存储，API 返回 Unix 毫秒
- 前端：Vite + React 18 + React Router + TanStack Query + Ant Design 5 + ECharts 6（柱图按需）
- 认证：Casdoor OIDC 统一身份；Better Auth 只负责会话；应用不提供本地账号、本地密码或管理员预置
- 角色：Casdoor `roles` claim 映射本地 `admin` / `user`；命中 `CASDOOR_ADMIN_ROLE`（默认 `pdca_admin`）即管理员，同时有普通角色也取管理员；每次登录同步
- 测试：Vitest（单元与集成）、Playwright（e2e）
- 开发运行：tsx

## 3. 数据与隔离

Schema 边界：

- `auth`：Better Auth 身份核心（user / session / account / verification）
- `app.projects` / `app.project_members`：项目与成员，由 `pdca_auth` 访问
- `app` 业务表（items / logs / reviews / actions）都带 `project_id`，指向 `app.projects.id`，删除规则 `RESTRICT`；`app.admin_audit` 记录平台支持操作

`reviews` 关键字段：`achieved`、`evidence`（达成时的实际结果）、`gap`、`reason`、`nextAction`、`outcome`。

操作者归属：`logs/reviews/actions` 都有 `created_by`；`logs/actions` 另有 `updated_by`，写入时默认取 `app.user_id`，API 返回 `Actor { id, name, email }`；迁移前历史记录回填为项目 owner。

数据库角色：

- `pdca`：owner，仅迁移与运维
- `pdca_app`：应用连接，受 RLS 约束
- `pdca_auth`：BYPASSRLS，仅身份、项目成员解析与项目服务使用

隔离规则：

- 业务表全部启用 RLS，策略为 `project_id = app.project_id`；项目/成员表由服务层校验后经 `pdca_auth` 访问
- 每个请求在事务里设置 `app.project_id` 和 `app.user_id`；没有项目上下文时默认看不到任何业务行
- 迁移账本在 `app._migrations`，SQL 手写，文件名与 `meta/_journal.json` 必须一致

## 4. 状态机

持久状态：`plan`（计划中）、`doing`（执行中）、`done`（已完成）；归档由 `archivedAt` 表示。

合法流转：

- `plan -> doing`：开始执行
- `doing -> done`：检查达成
- `doing -> doing`：未达成且选择 `continue`，更新截止时间
- `doing -> 归档`：归档；未达成选择 `abandon` 或 `carryOver` 时同样归档

规则：

- 只有 `doing` 可提交检查；`plan`、`done`、归档事项一律拒绝
- 达成必须提供 `evidence`（非空，≤2000 字），事项转 `done`；可选 `nextAction` 沉淀为改进项
- 未达成必须提供 `gap` 或 `reason` 至少一项，并选择 `continue` / `carryOver` / `abandon`
- `continue` 必须给未来 `dueAt`；`carryOver` 必须给 1–5 条下一轮事项，原事项归档
- `nextAction` 非空时同时生成一条改进项
- `done` 是终态，不可编辑、不可归档；归档可恢复，恢复后回到归档前状态
- 所有禁止动作在 service 层抛错，路由不重复判断；Zod 负责入参形状

## 5. API

统一前缀 `/api`。错误响应 `{ "error": { "code", "message" } }`。

认证：`/api/auth/*` 由 Better Auth 处理（Casdoor OIDC 登录、会话、登出）；应用不提供本地登录或 auth-mode 切换。业务接口无会话一律 401。会话闲置 12 小时过期，活跃期间自动续期（最多每小时一次）。

项目：`GET/POST /api/projects`；`GET/PATCH /api/projects/:id`；`POST /api/projects/:id/members`；`DELETE /api/projects/:id/members/:memberId`。业务接口必须带 `X-Project-Id`（单项目时可省略），服务端校验成员关系后设置项目上下文。

平台管理：`GET /api/admin/{overview,users,projects,audit}`；`POST /api/admin/projects/:id/{archive,restore,transfer}`。仅 `role=admin` 可访问，只回元数据并写 `app.admin_audit`，不进入业务表。

事项：

- `GET /api/items`：筛选 `status`、`priority`、`tag`、`due=today`、`archived`、`q`、`from`、`to`、`limit`、`cursor`、`sort=updated|due|priority`；键集分页，返回 `{ items, nextCursor }`
- `POST /api/items`、`GET/PATCH /api/items/:id`
- `POST /api/items/:id/start|archive|restore`
- `POST/GET /api/items/:id/logs`：POST 可选 `createdAt`（Unix 毫秒，补记执行时间，拒绝未来时间），省略记当前时间
- `PATCH/DELETE /api/items/:id/logs/:logId`：执行中可改内容/用时/执行时间，或删除记录
- `POST /api/items/:id/reviews`

改进项：

- `GET /api/actions?filter=open|converted|all`
- `POST /api/actions/:id/convert`：只能转换一次，重复返回 409

看板：

- `GET /api/dashboard/stages`：四阶段计数
- `GET /api/dashboard/check-queue`：检查队列，只收「今天到期」或「已逾期」的执行中事项（提前完成走详情页检查）
- `GET /api/dashboard/today`：逾期、待检查、未排期、今日到期、执行中
- `GET /api/dashboard/closure`：本周闭环摘要
- `GET /api/dashboard/weekly?week=YYYY-Www`：本周检查明细

数据与账号：

- `GET /api/export`
- `GET /api/health`：免登录，执行 `select current_database()` 后返回 `{ status, time, database }`；数据库异常返回非 200

## 6. 前端

路由：

- 侧栏顶部项目切换器 + 项目设置（改名、私有/共享、成员邀请/移除）；移动端在顶栏左侧显示紧凑切换器；首次登录自动创建一个私有项目
- `/today` 今日总览（默认首页）：逾期 / 待检查 / 未排期 / 今日到期 / 执行中，同一事项只出现一次；桌面页面头部右侧（今日 / 全部 / 改进 / 周回顾）或移动端底部中央 + 新建（桌面快捷键 N），快速新建默认只填标题
- `/items` 唯一事项列表，`?stage=plan|doing|check|done|archived` 阶段筛选；`/items/:id` 详情（四段循环，可编辑/改期）
- `/act` 改进池（跨任务外环）；`/weekly` 本周回顾；`/admin` 仅平台管理员可见，其他账号重定向到今日
- `/plan`、`/do`、`/check` 重定向到 `/items` 对应透镜；`/actions` 重定向到 `/act`

组件：`PageHeader`、`MobileTabs`、`WheelMark`、`ProjectSwitcher`、`ProjectDialog`、`ItemForm`、`ItemEditDialog`、`QuickAddDialog`、`LogForm`、`LogList`、`ItemLogPanel`、`ActorLabel`、`ReviewForm`。

视觉：组件外观由 Ant Design token 控制，集中在 `theme.tsx`（主色 indigo `#4b57e0`、fontSize 13、controlHeight 32、圆角 8，暗色由 `prefers-color-scheme` 切换）；`index.css` 只保留布局、表格微调与四阶段色；`WheelMark` 四轮环为唯一自绘标志。

交互：

- TanStack Query 管请求与缓存失效，失效范围集中在 `lib/cache.ts`
- 检查表单：选达成显示“实际结果”；选未达成显示偏差/原因/去向
- 任务中心：P·D·C 不再是独立页面，而是事项列表的阶段筛选；详情页用两栏把 P 预期 / D 新记录 / C 检查 / A 改进固定在左侧，执行记录独立在右侧滚动，顶部循环进度条定位当前步
- 列表只读：点行直接打开完整详情；详情页左侧固定 P 预期/D 新记录/C 检查/A 改进卡片，右侧只放执行记录并独立滚动
- 执行记录可填执行时间与用时，执行中可编辑/删除
- “待检查”筛选与今日页分组共用同一口径（今天到期/已逾期的执行中事项）；周回顾独立在 `/weekly`，可切上一周/下一周
- 表单错误就近展示；空状态给明确下一步；界面中文

## 7. 目录

    apps/server/src/
      app.ts auth.ts index.ts
      db/pg/{schema,auth-schema,client,migrate-cli}.ts + migrations/
      routes/{items,logs,reviews,actions,dashboard,data,projects,admin}.ts
      services/{item,log,review,action,stage,closure,weekly,week-stats,dashboard,export,project,admin}-service.ts
      lib/{errors,validation,http,dto,pagination,session,env,actors,heartbeat}.ts
      test/{helpers,boundaries,rls}.ts
    apps/web/src/
      api/{client,auth,projects,admin}.ts
      lib/{format,labels,cache,hooks,item-actions,auth}
      components/  pages/（含 AdminPage）
    packages/shared/src/{types,time,index}.ts

## 8. 质量门禁

每轮交付前运行 `npm run verify`：

- 类型检查（含 e2e）
- 服务层覆盖率：行/语句/函数 ≥ 90%，分支 ≥ 80%
- 构建
- 护栏检查：单文件 ≤ 400 行；迁移账本一致；重复率 ≤ 1.3%

另外：

- `npm run test:e2e`：7 条主链路，需要本机 Chrome 与测试库
- 覆盖率只统计 `apps/server/src/services/**`，不为 UI 追数字

## 9. 部署与数据

- 部署手册见 `docs/DEPLOY.md`（Linux 单机 + systemd + nginx）
- 连接串在 `.env.local`：owner、应用、认证三个角色分开
- 迁移用 `npm run db:migrate`，不在启动时自动跑 DDL
- 默认监听 `127.0.0.1`；公网必须反向代理 + HTTPS + 访问控制
- `GET /api/export` 导出当前项目 JSON；全库备份与同步由外部 Flink / DataX 负责，不在应用内实现
- 监控优先由 Kuma 主动抓 `/api/health`；仅当 Kuma 抓不到时才配置 `KUMA_PUSH_URL` 推送心跳，发送前先做数据库探活
- 不提交 `.env.local`

## 10. 工作方式

1. 先读本文件与 README，输出“已有 / 缺失 / 风险”。
2. 需求先评审：给方案、代价与替代方案，得到确认后再动手，不擅自实现。
3. 只做最小纵向切片，不顺手扩大使用面。
4. 每完成一个切片跑 `npm run verify`；涉及交互再跑 e2e。
5. 术语一个概念一个词：事项、执行中、检查、执行记录、工作台。
6. 不新增实体、字段或接口，除非用户明确要求。
7. 规格冲突以本文件为准，并把假设写回文档。

## 11. 完成定义

- 数据库与迁移已更新且账本一致
- service 规则已实现，Zod 已接入
- 前端可用，或明确说明本轮不涉及
- `npm run verify` 与相关 e2e 通过
- README 或本文件已同步
