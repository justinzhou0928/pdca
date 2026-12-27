# PDCA v2 架构与实施蓝图

> 状态：已确认，按此重构。旧 `items / plan_nodes / logs / reviews / actions` 模型整体废弃，不提供数据、接口或页面兼容。

## 1. 产品边界

- `Project` 是协作与权限边界，也是数据隔离范围。
- 一个项目内有很多 `Objective`，每个目标就是一个完整的 PDCA 循环。
- 不引入 Workspace / 公司 / 部门层级。
- 成功标准先支持：必填文字标准 + 可选结构化指标（基线、目标、当前值、方向、单位）。

## 2. 领域模型

```text
Project
 ├─ Objective
 │   ├─ success_criteria, optional metric
 │   ├─ CheckIn  (C：状态、实际结果、障碍、下一步、决策、快照)
 │   ├─ WorkItem (P/D：可多级父子)
 │   ├─ Comment
 │   └─ Activity (只读)
 ├─ WorkItem (允许 objective_id = null，作为独立任务)
 ├─ Worklog
 └─ Activity
```

### Objective

- `title / description / success_criteria`
- `owner_id / reviewer_id / due_at / next_check_at`
- `status`: `on_track | caution | off_track | achieved | cancelled`
- 可选指标：`metric_name / metric_unit / metric_direction / metric_baseline / metric_target / metric_current`
- 进度由后端按指标基线与目标计算；无指标时由任务完成数计算。
- 关闭后允许重开，重开写 Activity。

### WorkItem

- `title / description / status / owner_id / due_at / position`
- `status`: `todo | doing | done | cancelled`
- `parent_id` 自关联；父子项必须属于同一 project，且同一 objective（或同为独立任务）。
- `origin_check_in_id` 可空；用于“检查下一步直接生成任务”。
- 父项自己的状态独立，子项完成数单独统计，不做重复的“节点完成态”。
- 所有层级都是普通 WorkItem，没有 `node / plan` 类型。

### CheckIn

- `status`: `on_track | caution | off_track`
- `result`（必填实际结果）、`blockers`、`next_step`
- `decision`: `continue | adjust | complete | stop`
- `metric_value`、`work_done`、`work_total` 作为提交时快照
- `complete` 必须带 `retrospective`，目标变成 `achieved`；`stop` 变 `cancelled`
- `continue / adjust` 不关闭目标；可同时把下一步创建为 WorkItem

### 人的叙述与系统事件分开

- `Comment`: 人写的进展、讨论，可编辑，保留更新时间。
- `Worklog`: 工时，挂在 WorkItem 上。
- `Activity`: 用例在业务事务中自动写入的系统事件；不可编辑，通过 SQL 权限与接口保证。

### 改进项

不再有 `Action` 表。检查产生的后续直接是带 `origin_check_in_id` 的 WorkItem。“改进项”页面是 WorkItem 的保存视图。

## 3. 模块（模块化单体）

```text
apps/server/src/modules/
  identity/    Better Auth 本地账号 / 可选 GitHub OAuth
  access/      Project、成员、角色、ProjectContext
  objectives/  Objective、CheckIn、关闭/重开、指标
  work/        WorkItem、层级、排序、Worklog
  timeline/    Comment、Activity
  insights/    Today、周检查、只读统计
  platform/    平台管理员与审计
```

规则：

- 模块拥有自己的 `routes / service / schema / tests`。
- 跨模块不能直接读对方的表；只调用公开 service。
- 所有业务写操作用例内部完成：校验 → 业务写入 → Activity → 提交，同一事务。
- `apps/web/src/features/` 与后端模块同名；公共 UI、API 请求、项目上下文放 `shared/`。
- `packages/shared` 是跨端类型与权限能力的唯一来源。

## 4. 权限

共享能力矩阵 `capabilitiesForRole(role)`：

- `viewer`: 只读，没有写能力。
- `editor`: 目标/任务/检查/评论/工时等业务写能力。
- `owner`: editor 的全部能力 + 项目设置、成员管理。

服务端每个写路由都检查能力；前端不再自己猜按钮是否可见，直接从当前 `ProjectSummary.role` 取能力。只读用户看不到编辑按钮、也不会发出写请求。

## 5. 数据与隔离

- 默认数据库是 PGlite（内置，数据目录 `data/pglite`）；设置 `DATABASE_URL` 时使用外部 PostgreSQL。两者共用同一套 PostgreSQL 方言的 Drizzle schema 与迁移。
- 应用只有一个连接池和一个数据库账号；不启用数据库 RLS，不拆分业务/认证角色。
- 隔离在应用层：请求先校验登录和项目成员关系；所有业务查询必须带 `project_id`；跨项目资源按不存在处理；能力矩阵控制写权限。
- 所有业务写操作用一个事务完成业务写入与 Activity。
- 项目邀请使用一次性令牌（只存哈希、有有效期），禁止按邮箱自动授予成员权限。
- 新表全部从零建：不保留旧业务表，不 migrating 旧数据。
- DB 约束能表达的就放 DB：状态枚举 CHECK、标题非空、工时范围、同项目约束；不把一致性只留给前端。
- 迁移基线重写为一份新的初始迁移，旧 0017–0024 等业务迁移全部删除。

## 6. API 约定（第一阶段核心）

```http
GET    /api/projects
POST   /api/projects
GET    /api/projects/:id
PATCH  /api/projects/:id
POST   /api/projects/:id/members
DELETE /api/projects/:id/members/:memberId
POST   /api/invites/accept

GET    /api/objectives?status=&q=
POST   /api/objectives
GET    /api/objectives/:id
PATCH  /api/objectives/:id
GET    /api/objectives/:id/work-items
POST   /api/objectives/:id/work-items
GET    /api/objectives/:id/check-ins
POST   /api/objectives/:id/check-ins
POST   /api/objectives/:id/reopen
GET    /api/objectives/:id/activity
POST   /api/objectives/:id/comments
GET    /api/work-items?status=&objectiveId=&q=
PATCH  /api/work-items/:id
POST   /api/work-items/reorder
POST   /api/work-items/:id/worklogs

GET    /api/dashboard/today
GET    /api/dashboard/weekly
GET    /api/export
```

所有业务请求带 `X-Project-Id`。未带且用户只有一个项目时自动选中；多项目必须显式选择。

## 7. 前端页面

- 今日：今日要推进的任务、待检查目标、最近动态
- 目标：目标卡片（状态、关键结果、当前/目标、任务数）
- 目标详情：任务 / 检查 / 动态三个 tab；右上角“写检查”抽屉
- 任务：全部 WorkItem 表格
- 周检查：待检查目标、本周检查、检查产生的后续任务
- 项目设置：成员与权限
- 平台管理：沿用仅管理员入口，适配新目标/任务统计

视觉方向以 `docs/redesign/prototype/` 为准：左栏导航 + sticky 顶栏 + 细边框白卡 + indigo 主色 + 紧凑数据密度。移除线性 P→D→C→A Stepper 和旧“方案树 / 执行记录”文案。

### 宽屏布局规则

页面画布不再设置全局 1320px 上限。宽屏按内容类型分配空间，而不是把卡片拉宽或加入无数据依据的占位内容：

- 目标列表是索引网格：按可用宽度从 2 列增至 3 列（≥1520px）和 4 列（≥1880px），让更多目标同屏出现。
- 今日（≥1860px）分成三栏：任务主列、等你检查、本周聚焦；周检查把待检查目标与已完成检查并排，右栏保留检查后续任务。
- 目标详情的主内容列最多 1100px，右侧上下文栏吸收剩余宽度；≥2300px 时右栏内部可拆为两列。正文行宽仍受限制，任务树和数据表格使用可用宽度。
- 结果少于列数时允许留白。新增宽屏内容必须来自真实数据（例如本周待检查、项目动态），不加入常驻的装饰卡片。

## 8. 执行顺序

1. 新蓝图、共享类型与权限矩阵
2. 新 schema / 迁移 / 类型化 DB
3. access → objectives → work → timeline/insights 服务与路由
4. 前端页面按新 domain 重做
5. 删掉旧表、旧路由、旧页面、旧测试；不留兼容层
6. 类型检查、构建、guard
7. 迁移、接口与 E2E 验证（默认使用 PGlite，无需外部数据库；外部 PostgreSQL 作为可选连接模式）

## 9. 明确不做

- 不保留旧 `/api/items`、`/api/actions`、plan-tree、logs 路由
- 不保留旧数据迁移脚本与旧前端缓存
- 不把自动事件写成可编辑的“日志”
- 不把改进项建成独立领域对象
- 不引入微服务、GraphQL、Elixir/Operately 或全量 Plane
