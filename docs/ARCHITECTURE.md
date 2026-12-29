# 架构说明

> 本文描述当前 v2 实现。v1 的 `items / plan_nodes / logs / reviews / actions` 模型及数据不兼容。

## 1. 产品边界

- **Project** 是协作、可见性与数据隔离的边界。
- 一个项目内可以有多个 **Objective**，每个目标是一个完整的 PDCA 循环。
- 不引入 Workspace / 公司 / 部门等额外层级；跨项目的汇总由平台管理员入口或项目切换完成。
- 成功标准以必填文字为主，可选结构化指标（名称、单位、方向、基线、目标、当前值）。
- 界面的一等语言是 `zh-CN` 与 `en`。语言偏好存于账号，未登录时跟随浏览器本地偏好并以实例默认语言回退；语言、用户内容与业务时区相互独立。
- 任务提醒在界面内由全局提醒中心承载；Windows 桌面版通过 Tauri 官方通知插件发送本地系统通知。系统不依赖邮件服务器。

## 2. 领域模型

```text
Project
 ├─ Objective
 │   ├─ success_criteria + 可选 metric
 │   ├─ CheckIn      检查：状态、结果、障碍、下一步、决策、快照
 │   ├─ WorkItem     任务：可多级父子
 │   ├─ Comment      人写的讨论
 │   └─ Activity     系统事件（只读）
 ├─ WorkItem         允许 objective_id = null 的独立任务
 │   ├─ RecurringTaskSeries  可选：RRULE、时区、开始时间、启用状态
 │   └─ Reminder      每个用户、每个提前量的界面内提醒状态
 ├─ Worklog          挂在 WorkItem 上的工时
 └─ Activity
```

### Objective

- 字段：`title / description / success_criteria / owner_id / reviewer_id / due_at / next_check_at / checkin_cadence_days`。
- 当前界面允许设置负责人；审核人字段保留在数据模型中，但在真实评审流程实现前不展示，`reviewer_id` 不驱动任何审批状态。
- 状态：`on_track | caution | off_track | achieved | cancelled`；关闭后可以重开，重开会记录 Activity。
- 可选指标：`metric_name / metric_unit / metric_direction / metric_baseline / metric_target / metric_current`。
- 进度由指标计算并显示为“目标达成度”；没有指标时按已完成任务数除以未取消任务数计算，并明确标记为任务进度。
- 关闭状态（`achieved / cancelled`）与 `closed_at` 由数据库 CHECK 约束保持一致。

### WorkItem

- 字段：`title / description / status / owner_id / due_at / position / parent_id / objective_id / origin_check_in_id / completed_at`，以及日历字段 `all_day / reminder_offsets_minutes / recurrence_series_id / occurrence_at`。
- 状态：`todo | doing | done | cancelled`。
- 父子项必须在同一 project、同一 objective（或同为独立任务）；父项与子项状态各自独立。
- 所有层级都是普通 WorkItem，没有单独的 node / plan 类型。
- `origin_check_in_id` 记录任务是否来自某次检查的“下一步”。
- 目标摘要同时返回最新检查对应的后续任务；下一次写检查时会展示上一轮决策、下一步和后续任务状态，用于验证改进是否有效。
- 带 `recurrence_series_id` 的任务是定期系列的实例；同一系列按 `occurrence_at` 防止重复生成。

### Calendar、RecurringTaskSeries 与 Reminder

- `RecurringTaskSeries` 保存 RRULE、时区、起始时间、全天/定时与提醒设置；读取日历时按需生成实例，重复实例本身仍是普通 WorkItem。
- 定期实例编辑分为“仅此次”和“此次及未来”。未来编辑只更新系列与未来未完成实例的标题、描述、负责人和提醒；时间安排与重复规则保持不变。停止系列会取消所有未完成实例并停止后续生成，按 objective → series 顺序加锁。
- `Reminder` 按任务、用户和提前量保存提醒时间与 `pending / read` 状态；支持标记已读与稍后提醒。提醒只管理自身状态，不改变任务状态；界面内由全局提醒中心展示；Windows 桌面版可发送系统通知。

### CheckIn

- 状态：`on_track | caution | off_track`。
- 字段：`result`（必填）、`blockers`、`next_step`、`decision`、可选的 `metric_value` 与 `retrospective`。
- 决策：`continue | adjust | complete | stop`。
- `complete` 必须填写复盘，并把目标置为 `achieved`；`stop` 置为 `cancelled`；`continue / adjust` 不关闭目标。
- 提交时保存 `work_done / work_total / metric_value` 快照。
- 提交检查时可以同时把 `next_step` 创建为后续 WorkItem（记录 `origin_check_in_id`）。
- 重开操作只允许针对已关闭的目标；重开时排下一次检查。

### Comment、Worklog 与 Activity

- **Comment**：人写的进展与讨论，属于某个 objective；当前支持新增和列表读取，编辑/删除接口尚未提供。
- **Worklog**：工时，挂在具体 WorkItem 上；记录分钟数、说明和发生时间。
- **Activity**：业务用例在**同一事务**中自动追加的系统事件（如创建目标、状态变化、提交检查、写工时）；API 只读，不提供修改/删除路由。
- 不设独立 `Action` 表：检查产生的“改进项/下一步”直接成为带 `origin_check_in_id` 的 WorkItem。

## 3. 模块划分（模块化单体）

```text
apps/server/src/
  modules/
    identity/   Better Auth 配置、用户/会话/账号 schema、认证方式发现、桌面自动登录
    access/     Project、成员、角色能力、邀请令牌、项目解析
    objectives/ Objective、CheckIn、指标、进度 DTO
    work/       WorkItem、任务树、排序、Worklog
    calendar/   日历事件、RRULE 定期任务实例、界面内提醒
    timeline/   Comment、Activity 与活动摘要
    insights/   Today / Weekly 仪表盘、项目 JSON 导出
    platform/   平台管理员：概览、用户/项目元数据、归档/恢复/转让、审计
  infra/        数据库连接与事务、HTTP 封装、错误、校验、Actor 加载
  db/           Drizzle schema 汇总、迁移执行器、SQL 迁移文件
```

约定：

- 模块拥有自己的 `routes / service / schema`；业务写入在所属模块的用例内完成。
- 写用例在同一个数据库事务中完成：校验 → 业务写入 → Activity → 提交，失败整体回滚。
- 跨模块优先通过公开 service / DTO 复用；跨模块只读统计可以使用共享 schema，但必须保持项目范围条件。
- `packages/shared` 是跨端类型、输入类型、权限矩阵、指标与时间工具的唯一来源。
- 前端 `apps/web/src/features/` 按业务页面组织；公共组件、项目上下文、API 客户端在 `components/` 与 `lib/`、`api/`。

## 4. 权限与项目隔离

### 角色能力

| 角色 | 能力 |
|---|---|
| `viewer` | 只读：查看项目数据、导出当前项目 |
| `editor` | viewer 全部能力 + 目标/任务/检查/评论/工时等业务写操作 |
| `owner` | editor 全部能力 + 项目设置、成员管理与邀请 |

- 权限矩阵定义在 [packages/shared/src/permissions.ts](../packages/shared/src/permissions.ts)。
- 服务端写路由用 `requireCapability` 检查当前项目角色；前端仅根据同一矩阵隐藏入口，不能替代服务端检查。
- 平台管理员（`auth.user.role = 'admin'`）可访问 `/api/admin/*`，可查看全局用户/项目元数据、归档/恢复项目、发起所有权转移并查看审计日志。平台管理员只由受安装令牌保护的安装流程或桌面启动令牌引导创建，普通注册不会提权。

### 请求与隔离流程

```text
浏览器
  → /api/auth/*（Better Auth 会话）
  → API 认证中间件：读取会话用户
  → 项目解析：X-Project-Id → 校验成员/所有权
      · 未带头且只有一个项目：自动选中
      · 未带头且有多个项目：403 NO_PROJECT
      · 未登录：401
  → 业务路由：能力检查 + 开启事务
  → 服务函数：所有查询都带 projectId
  → 提交事务并返回
```

- 业务服务函数（目标、任务、检查、评论、活动、仪表盘、导出等）都显式接收 `projectId` 并在查询中过滤；不能只按数字 id 读取项目内资源。
- 跨项目访问统一按“不存在”处理（404）；非成员解析项目失败返回 403；viewer 的写操作返回 403。
- 登录、成员解析和业务查询共用一个数据库连接池和一个数据库账号；**没有数据库 RLS 或业务/认证分离的数据库角色**。
- 数据库层仍保留外键、唯一约束、CHECK 约束和级联行为，保证数据完整性。
- 新增业务查询时必须：把 `projectId` 传入服务函数、在 SQL 条件中过滤、补充跨项目测试。

### 邀请与成员

- 项目所有者通过 `POST /api/projects/:id/members` 邀请成员；系统生成随机的一次性令牌，只在数据库保存 SHA-256 哈希和过期时间（7 天）。
- 被邀请成员登录/注册后打开 `/join?token=...`，前端调用 `POST /api/invites/accept` 绑定当前登录用户并清除令牌。
- 邮箱只作为成员展示标签，**不会按邮箱自动认领或授予权限**；令牌只能使用一次。
- 已加入成员调整角色时只更新角色，不生成新令牌；待接受成员的再次邀请会刷新角色与令牌。
- 列表/设置接口不会返回令牌值；令牌仅在生成/刷新时返回一次。
- 管理员发起的项目所有权转移同样先写入一次性令牌（24 小时、只存哈希），目标账号在 `/transfer?token=...` 显式确认后才变更所有者；原所有者保留为 editor。

## 5. 数据访问与事务

- 数据库访问入口是 `apps/server/src/infra/db.ts` 的统一接口；默认使用 PGlite，设置 `DATABASE_URL` 时使用外部 PostgreSQL。业务代码只使用 `pool.transaction`（Drizzle），不再自行拼裸 `BEGIN/COMMIT`；迁移器是唯一持有独占原始连接的内部组件。
- 业务请求通过 `runIn(c, fn)` 开启事务；`withTransaction` 将业务写入与 Activity 放在同一事务中。
- PGlite 模式只有一个连接，HTTP 请求、后台周期任务调度和启动迁移都通过同一个 `pool.exclusive` 互斥租约，保证事务边界不交错；外部 PostgreSQL 使用常规连接池和独立事务。
- 迁移在服务启动时自动执行，也可以手动运行 `npm run db:migrate`；迁移细节见 [DATABASE.md](DATABASE.md)。

## 6. API 概览

```http
# 公共
GET  /api/livez                      进程存活
GET  /api/readyz                     数据库就绪
GET  /api/health                     就绪 + 数据库信息；桌面启动带 challenge 时返回 HMAC 证明
GET  /metrics                        请求/延迟/运行时指标（回环或 Bearer 令牌）
GET  /api/setup/status               运行模式：setupRequired / desktop / setupStage / defaultLocale；仅桌面返回 dataDir / logDir
POST /api/setup/test                 安装令牌保护：测试数据库连接
POST /api/setup/apply                安装令牌保护：保存选择并创建管理员
GET  /api/auth-methods
*    /api/auth/*                     Better Auth
POST /api/desktop/session            仅桌面版启用；token 在 x-desktop-bootstrap-token 头中
PATCH /api/me/preferences            已登录账号的语言偏好（不属于项目作用域）

# 项目与邀请（需要登录；先于项目中间件）
GET    /api/projects
POST   /api/projects
GET    /api/projects/:id
PATCH  /api/projects/:id
POST   /api/projects/:id/members
DELETE /api/projects/:id/members/:memberId
POST   /api/invites/accept
POST   /api/transfers/accept         目标账号确认一次性所有权转移

# 目标（需要项目上下文）
GET    /api/objectives?status=&q=
POST   /api/objectives
GET    /api/objectives/:id
PATCH  /api/objectives/:id
POST   /api/objectives/:id/reopen
GET    /api/objectives/:id/work-items
POST   /api/objectives/:id/work-items
GET    /api/objectives/:id/check-ins
POST   /api/objectives/:id/check-ins
GET    /api/objectives/:id/activity
POST   /api/objectives/:id/comments

# 任务（需要项目上下文）
GET    /api/work-items?objectiveId=&status=&q=
POST   /api/work-items
GET    /api/work-items/:id
PATCH  /api/work-items/:id
POST   /api/work-items/reorder
POST   /api/work-items/:id/worklogs
GET    /api/recurring-series/:id
PATCH  /api/recurring-series/:id      更新未来未完成实例的标题、描述、负责人和提醒
POST   /api/recurring-series/:id/stop 停止系列并取消其未完成实例

# 仪表盘与导出（需要项目上下文）
GET    /api/dashboard/today
GET    /api/dashboard/weekly
GET    /api/export

# 日历与提醒（需要项目上下文）
GET    /api/calendar?from=&to=&scope=  日历事件、定期实例与目标检查
GET    /api/reminders
POST   /api/reminders/read-all
POST   /api/reminders/:id/read
POST   /api/reminders/:id/snooze

# 平台管理员
GET  /api/admin/overview
GET  /api/admin/users
GET  /api/admin/projects
GET  /api/admin/audit
POST /api/admin/projects/:id/archive
POST /api/admin/projects/:id/restore
POST /api/admin/projects/:id/transfer-request  选择目标 userId 并生成一次性确认链接
```

前端 API 客户端会为项目内业务请求添加 `X-Project-Id`；服务端在未带头且用户只有一个可用项目时自动选中，多项目时返回 `NO_PROJECT`。成功响应直接返回 DTO（对象或数组），错误响应统一为 `{ error: { code, message } }`；具体 DTO 见 `packages/shared/src/types.ts`、[packages/shared/src/calendar.ts](../packages/shared/src/calendar.ts) 与各模块 service。

## 7. 前端结构

- **登录/注册**：Better Auth 邮箱密码（至少 10 个字符）；GitHub OAuth 仅在服务端配置了客户端时显示。暂无邮箱验证与找回密码。
- **主框架**：左侧导航（今日、目标、任务、周检查；管理员额外显示平台管理）；左上角项目切换器；顶栏保持搜索 + 提醒铃铛；左下角账户菜单显示当前用户并提供界面语言选项，Web 版同时在菜单中提供「退出登录」。桌面版与 Web 共用同一套页面和顶栏，不显示原生菜单栏。
- **运行模式**：启动时从服务端 `/api/setup/status` 读取 `setupRequired`、`desktop`、默认语言，以及仅桌面返回的 `dataDir` / `logDir`，通过运行模式上下文提供给界面，不解析 WebView 的 User-Agent。离线桌面版自动登录本机账号，因此账户菜单不显示「退出登录」，改为提供「本地数据与备份…」（数据目录、日志目录、备份说明、关于）与「退出应用」；桌面应用的退出也可通过托盘右键「退出」完成。
- **项目切换器**：切换项目、新建项目、项目设置。项目设置入口只在下拉菜单中，不在侧边栏重复出现。
- **项目设置弹窗**：基本信息（所有者可改）、成员列表与邀请链接、数据导出（导出当前项目 JSON）。非所有者只读，不能修改设置或管理成员。
- **页面**：
  - 首次安装向导：服务端 `setupRequired = true` 时替代登录页与主界面，选择内置 PGlite 或外部 PostgreSQL。
  - 今日：一屏月历（可切换周/年/日程）与选中日期的当天安排；待推进、待检查与界面内提醒；新建目标/任务入口。
  - 目标：目标卡片索引与状态/关键词筛选。
  - 目标详情：任务 / 检查 / 动态三个 tab，右上角“写检查”抽屉。
  - 任务：全部 WorkItem 列表与筛选。
  - 周检查：待检查目标、本周检查、检查产生的后续任务。
  - 平台管理：平台管理员概览、用户、项目、审计与归档/恢复/转让。
  - 接受邀请：`/join?token=...` 登录后自动接受并切换到加入的项目。
- **项目状态**：当前项目 ID 只由 ProjectProvider 状态持有并持久化到 `localStorage` 的 `pdca.project.id`；每次项目作用域请求显式把项目 ID 传给 API 客户端生成 `X-Project-Id`，不再写入模块级可变全局或在 render 期间产生副作用。切换项目时只清理项目作用域缓存并离开旧项目详情路由。
- **运行语义**：`GET /api/calendar` 只读；周期任务由有界后台调度器向前滚动物化（最多回补 30 天、未来 90 天），关闭目标会取消未完成任务、删除提醒并停用重复系列。检查提交带 `clientRequestId`，网络重试重放同一结果。关闭目标产生的后续任务为独立任务（`objectiveId = null`）。
- **国际化**：界面文案来自 `apps/web/src/i18n/locales/{en,zh-CN}`；状态和活动使用稳定代码 + 结构化数据在界面本地化。日期/数字使用 `Intl`，FullCalendar 随语言切换 locale；切换语言不改变内容或业务时区。关闭目标前会展示将取消的任务和停用的系列数量并要求确认。
- **提醒中心**：顶部铃铛打开模态提醒中心，按任务聚合所有当前用户的已到期提醒（不受任务日期限制），只支持打开任务（导引到任务详情）、稍后 10 分钟和知道了/标记已读；不提供“完成任务”。今日页顶部唯一的「新建任务」会带入选中日期；侧栏按选中日期显示当天安排，可打开任务、稍后或标记已读提醒，不再重复提供创建入口，也不直接完成任务；任务完成/重开只在任务页与任务详情中由具有 `work_item:update` 权限的用户执行。
- **桌面通知**：桌面版使用 Tauri 通知插件，按 `(reminderId, remindAt)` 去重并轮询发送到期提醒；系统 Toast 仅展示标题与截止时间，不携带任务状态操作。应用需保持运行并获系统通知权限；安装版由快捷方式、便携版由当前用户 `HKCU\Software\Classes\AppUserModelId` 提供通知身份，均不需要管理员。功能边界见 [feature-boundaries.md](features/feature-boundaries.md)。
- **桌面与可访问性**：移动端使用 Radix Dialog 抽屉导航；Modal/Drawer 使用 Radix 焦点管理、Escape 和返回焦点。所有权转移与邀请页面位于项目无关路由，不依赖当前项目。
- **视觉资料**：原型在 [docs/design/prototype/index.html](design/prototype/index.html)，截图在 [docs/design/screenshots](design/screenshots/)；左栏导航、白色卡片、细边框、indigo 主色。

## 8. 明确不做

- 不恢复 v1 的表、路由、页面或数据迁移脚本。
- 不引入 Workspace / 公司 / 部门层级，不把改进项建成独立 Action 对象。
- 不把系统 Activity 做成可编辑的日志；Comment 与 Worklog 保持各自的语义。
- 不引入微服务、GraphQL 或额外的消息队列。
- 当前不包含：邮件通知、Web Push、短信、ICS 订阅、实时通知、找回密码、邮箱验证、评论编辑/删除接口、任务删除接口。

## 9. 开发与验证

```bash
npm run dev             # 默认 PGlite + Vite
npm run typecheck
npm run test:coverage
npm run build
npm run guard
npm run verify
npm run test:e2e        # Playwright；独立 PGlite 数据目录
npm run db:migrate      # 手动执行数据库迁移
```

- 服务端单测覆盖指标、权限矩阵、任务树组装、Activity 摘要、数据库模式解析与桌面登录会话辅助。
- Playwright 覆盖未登录入口、桌面模式隐藏退出、目标/任务/检查/复盘主流程、邀请链接加入，以及日历/定期任务/界面内提醒。
- E2E 默认使用 `data/e2e-pglite`，每次运行前会重置；不需要外部数据库。
