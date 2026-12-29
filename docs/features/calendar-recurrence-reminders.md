# 日历、定期任务与提醒 — 需求整理与方案调研

> 后续状态（2026-12-29）：在保留界面内提醒中心之外，已增加 Windows 桌面系统通知（应用运行时轮询）。通知与提醒只负责告知、导引和提醒自身状态（打开、稍后、知道了），不在任何通知界面直接完成任务。系统不依赖邮件服务器，下文的外部邮件方案仅为早期调研记录。

> 状态：第一阶段已实现（2026-12-27），并在工业级整改中修正了时区、物化、提醒对账与关闭语义（见第 9.1 节）；提醒仅界面内显示。实现范围见第 9 节。
>
> 效果图：[今日页日历](../design/prototype/calendar-today.html)（[截图](../design/screenshots/calendar-today-mockup.png)）、
> [新建定期任务](../design/prototype/recurring-task-dialog.html)（[截图](../design/screenshots/recurring-task-dialog-mockup.png)）。
>
> 实现截图：[今日页](../design/screenshots/calendar-today-live.png)、[年视图](../design/screenshots/calendar-year-live.png)、[新建任务弹窗](../design/screenshots/new-task-dialog-live.png)。

## 1. 用户想解决什么

1. 在 **今日** 页面增加日历效果，能直观看到接下来一段时间的工作安排。
2. 经常有 **定期重复、且有截止时间** 的工作（例如每周例报、每月复盘、每季度总结）。
3. 在日历上看到 **自己的所有任务**，以及任务的 **执行/提醒进度**。
4. 需要 **定期提醒**（到期前提醒，可能还要支持重复提醒）。
5. 评估是否需要 **甘特图**，以及能否借鉴 Outlook Calendar 等成熟产品并复用 GitHub/React/TS 生态方案，而不是自己造轮子。

## 2. 当前实现与差距

| 能力 | 当前实现 | 差距 |
|---|---|---|
| 今日页 | 展示进行中任务、临近截止待办、待检查目标；只有列表 | 没有日历/周/月视图，不能按日期浏览 |
| 任务截止时间 | `WorkItem.dueAt`（单个时间戳，UI 以“当天结束”保存） | 没有开始时间、计划工期、依赖、全天/具体时刻类型 |
| 定期重复 | 无 | `WorkItem` 没有重复规则、实例、例外或暂停 |
| 目标检查周期 | `Objective.checkinCadenceDays + nextCheckAt`，提交检查后重排下一次 | 只在今日/周检查列表里出现，没有日历投影；不是通用重复任务 |
| 提醒 | 没有提醒表、通知中心、推送或邮件；仅靠页面上的到期列表 | 没有“提前多久提醒”、重复提醒、稍后提醒、已读/忽略状态 |
| 分配与进度 | 任务有 `ownerId/status`；目标有指标或任务完成比例 | 没有“我的任务”筛选；任务没有百分比进度 |
| 甘特图 | 无 | 缺少 Gantt 所需的开始时间、持续时长、依赖关系 |

结论：日历、定期任务和提醒是一组新的领域能力，不只是前端加一个组件。

## 3. 需求拆分

### 3.1 今日页日历（P0）

**目标**：打开今日页就能在一屏内看到“这个月有什么、今天要做什么”，点击事件能直接进入任务/目标。

- **版面（一屏方案）**：今日页改为“日历 + 当天详情”两栏，不再采用“日历卡片 + 下方重复的今日列表”。
  - 左侧主区是固定高度的月视图日历（默认月视图，可在原位切换周 / 年 / 日程）；不再跳转或增加独立的完整日历页面。
  - 右侧是固定高度的“当天安排”面板：显示当前选中日期（默认今天）的全部任务、目标检查、定期实例和提醒状态；面板内部滚动，不推动整页变长。
  - 移除原「今天要推进」「等你检查」两份与日历重复的独立列表；它们的内容进入右侧当天面板和日历事件。
  - 页头采用品牌化 Hero：左侧渐变图标 + 日期胶囊 + 带品牌渐变强调的主标题，右侧保留「待检查 / 已逾期 / 提醒」三个状态 chip 与操作按钮；与日历卡片重复的“本月 N 项安排……”说明句已移除。
- **忙碌日**：月视图每个日期单元格高度固定，最多展示 2 条事件（较矮屏幕 1 条），其余折叠为「+N 更多」；当日详情在右侧面板完整展示，因此不会把页面无限向下撑。
- **一屏约束**：桌面端 `main` 高度固定为视口剩余高度，页面本身不产生纵向滚动；右下当天面板内部滚动。窄屏/移动端再退化为上下堆叠和日程列表，并允许页面滚动。
- **事件来源**：
  - WorkItem：按 `dueAt` 落在日历上；显示状态、负责人、是否到期/逾期。
  - Objective：显示目标截止日期和下一次检查时间（`nextCheckAt`）；后续可显示按 `checkinCadenceDays` 推算的待检查日期。
  - 定期任务：每个生成的任务实例作为独立 WorkItem 事件显示。
- **筛选**：默认“我负责的”，可切换到“项目全部”；按任务状态、事件类型过滤。
- **信息层次**：月视图单元格显示状态点、时间和截断标题；周视图/日程列表和右侧当天面板显示时间、负责人、所属目标、提醒状态；详情页/抽屉保留完整编辑。
- **提醒进度**：区分 upcoming（未到期）、due-soon（临近）、overdue（已逾期）、done（已完成）、cancelled（已取消）、snoozed（稍后提醒）；目标显示当前进度百分比。
- **交互**：
  - 点击任务事件打开任务详情/编辑弹窗；点击目标事件打开目标详情或检查抽屉。
  - 点击空白日期可新建任务并带入日期（P1）。
  - 拖拽改期（P1；需要处理定期任务“仅此次/整个系列”）。
- **数据范围**：后端按日期区间和当前项目查询，不能把整个项目的任务全拉到前端再过滤。
- **响应式**：窄屏自动切到“日程列表/周视图”，避免月视图挤压。

### 3.2 定期任务（P0）

**解决的问题**：每周例报、每月复盘、每季度总结等固定节奏、有截止时间的工作。

建议扩展 WorkItem，而不是新造一个完全平行的任务系统：

- **规则字段**：使用 iCalendar RRULE（如 `FREQ=WEEKLY;BYDAY=FR`、`FREQ=MONTHLY;BYMONTHDAY=-1`），保存 `rrule` 字符串、`timezone`（IANA 时区）、`dtstart`、`allDay`。
- **常用预设**：每天 / 每周（选星期几）/ 每月（选日期或“每月最后一天”）/ 每年；高级选项可扩展到自定义间隔、COUNT/UNTIL。
- **结束条件**：永不过期（需设置生成上限）、截止日期、发生次数；支持暂停/恢复/结束系列。
- **截止时间**：支持“全天（当天结束前）”和“具体时刻（如 17:00）”；按系列时区解释后存 UTC。
- **生成策略**：把重复规则生成的每个日期 **物化为普通 WorkItem**（建议生成未来 60–90 天，后续由后台任务继续补齐）；每个实例独立完成/取消/改期，保留 `series_id + occurrence_at` 唯一约束防重复。
- **编辑范围**：编辑系列时默认作用于“未来未完成的实例”；单个实例可单独改期或标记跳过（作为例外保留，不重新生成）。
- **层级**：P0 建议定期任务只作为独立任务或目标下的一级任务，不作为子任务（先避免子任务重排/完成态语义复杂化）。

### 3.3 定期提醒（P0 应用内 + P1 外部渠道）

- **提醒偏移**：任务/系列可配置多个提前量（如提前 1 天、提前 1 小时、到期时）；提供项目/用户默认值。
- **接收人**：默认任务负责人；未分配时回退到创建者/项目所有者（可实现为可配置，不在 P0 支持多个接收人）。
- **应用内提醒中心**：顶部/侧边显示未读数量；列表包含到期时间、任务/目标、剩余时间；支持“知道了/已读”“稍后提醒（10 分钟 / 1 小时 / 明天）”。
- **逾期状态**：到期后未完成转为逾期；可配置是否继续提醒/升级提醒。
- **重复提醒**：每个定期任务实例独立生成提醒；完成、取消或结束后不再提醒。
- **可靠性**：提醒状态存储在数据库，应用重启后能继续补发未处理提醒；扫描任务必须幂等，不能因为重启或重复执行发两次。
- **外部渠道需要单独确认**（见 §8）：
  - 应用内列表：零外部依赖，但只在打开应用时可见。
  - 邮件（SMTP）：通用、自托管可配置；需要 SMTP 和邮箱地址。
  - 浏览器 Web Push：需要 HTTPS、Service Worker、VAPID 密钥；自托管可行，但比应用内/邮件复杂。
  - ICS 订阅/导出：生成带 `RRULE` + `VALARM` 的 iCalendar 订阅地址，由 Outlook/Google/Apple 日历来提醒；适合作为“零推送基础设施”的补充，但单向只读。

### 3.4 甘特图（建议暂缓）

**关键判断：当前不建议做甘特图。**

- 甘特图的核心信息是 **开始时间、持续时长、依赖关系、进度**；当前 WorkItem 只有 `dueAt`（一个截止时间点），没有开始时间、工期、依赖和百分比进度。
- 用 `createdAt → dueAt` 硬画横条没有意义（创建时间不是计划开始时间）；只画截止点是“里程碑列表”，不是甘特图。
- 当前需求本质是“按日期看到所有任务和提醒”，**日历 + 日程列表 + 提醒中心**已经直接解决；甘特图更适合多周项目排期和任务依赖，而不是个人定期工作。
- 如果未来要做项目排期，建议先补 `plannedStartAt / plannedEndAt`（或开始时间 + 工期）、里程碑、依赖关系，再引入甘特图组件。

可选方案（届时再选）：

| 方案 | 版本/许可 | 评估 |
|---|---|---|
| [frappe-gantt](https://www.npmjs.com/package/frappe-gantt) | 1.4.2 / MIT | 原生 JS、无依赖；支持日/周/月/年视图、进度、依赖、拖拽、分组和新版 Timeline；需要自己包 React 组件，当前最值得考虑的候选 |
| [gantt-task-react](https://www.npmjs.com/package/gantt-task-react) | 0.3.9 / MIT | React + TypeScript 开箱即用，任务/里程碑/项目、拖动和进度；但维护活跃度相对较旧，选前要评估 |
| [wx-react-gantt (SVAR Gantt)](https://www.npmjs.com/package/wx-react-gantt) | 1.3.1 / GPLv3 或商业许可 | 功能完整、React 组件；GPLv3 / 商业授权需先确认许可是否符合项目 |
| FullCalendar Resource Timeline | 标准版 MIT；资源时间线为 Premium | 如果未来需要资源排期/Gantt 式时间线，需购买商业许可 |

## 4. 可以借鉴 Outlook 日历什么

Outlook Calendar 的组合方式与我们要做的方向一致：

- Outlook 的约会/会议可以设置 **重复**（每天/每周/每月/每年及间隔），并可 **单独编辑某一次** 或整个系列；
- 约会/会议/任务都有 **提醒**，可设置提前量、默认提醒，支持 **稍后提醒、忽略**，并有提醒窗口；
- 日历视图和 To Do 任务/提醒放在同一个日程语境里，用户按时间而不是按“数据表”浏览。

参考：[Microsoft Support — Create or schedule an appointment](https://support.microsoft.com/en-us/outlook/create-or-schedule-an-appointment)、[Add or delete notifications or reminders in Outlook](https://support.microsoft.com/en-us/outlook/calendar/add-or-delete-notifications-or-reminders-in-outlook)。

可以借鉴这些交互模型：重复设置、默认提醒、稍后/忽略、系列 vs 单次编辑、日历事件与任务统一。**不需要照搬** Outlook 的会议邀请/资源预定/多日历/Exchange 复杂度。

## 5. 生态方案调研（GitHub / npm，2026-12）

### 5.1 日历组件

| 方案 | 版本 / 许可 | 适合点 | 限制/注意 | 结论 |
|---|---|---|---|---|
| [FullCalendar React](https://github.com/fullcalendar/fullcalendar-react) | 7.2.0 / MIT（标准版） | 月/周/列表等视图齐全；时区、国际化、事件点击/拖拽、自定义 React 事件内容；React 17–19；有 [RRule 插件](https://fullcalendar.io/docs/rrule-plugin)（MIT） | 标准版 MIT；资源时间线等高级能力属于 [Premium](https://fullcalendar.io/pricing)；默认样式较重，需要用主题/自定义工具栏融入现有风格 | **首选**：功能完整、生态成熟、React 支持好 |
| [Schedule-X](https://github.com/schedule-x/schedule-x) | calendar 4.9.2 / react 4.1.0 / MIT | 现代、响应式、国际化、MIT；月/周等视图；有 [event-recurrence 插件](https://schedule-x.dev/docs/calendar/plugins/recurrence) | 官方说明重复插件只实现了部分 RFC 5545；某些规则（如带 position 的 BYDAY）不能用拖拽更新；外部 `rrule` 只适合只读展示，不能与拖拽/缩放交互混用 | 可选备选；若我们由后端生成具体实例，它的重复限制影响较小 |
| [react-big-calendar](https://github.com/bigcalendar/react-big-calendar) | 1.20.0 / MIT | API 简单、React 支持广（16–19）、可用 dayjs localizer；便于高度自定义样式 | 不内置重复规则，需要自己用 rrule 展开；拖拽等交互需要额外 addon；功能比 FullCalendar 少 | 轻量备选，不是首选 |
| [DayPilot Lite](https://www.daypilot.org/react/) | Lite / Apache 2.0（Pro 付费） | 日历/调度视图、资源排期；Lite 开源版可商用 | 高级能力/部分视图在 Pro；同样需要样式适配 | 备选，不作为首选 |

**建议**：选择 **FullCalendar Standard（MIT） + 官方 React 组件**，关闭它的默认工具栏或使用自定义工具栏，事件内容用 React 渲染成项目自己的白色卡片/indigo 风格；不购买 Premium，因为不需要资源时间线。

### 5.2 重复规则引擎

- **[rrule.js](https://github.com/jkbrzt/rrule)**（npm `rrule` 2.8.1，BSD-3-Clause）：RFC 5545 RRULE 实现，提供 `all / between / after / before`、`RRuleSet`、`exdate`、`tzid`，并且 TypeScript 类型完备。推荐 **服务端和前端预览共用它**，不要自己写日期递推和月底/闰年/夏令时逻辑。
- 注意 rrule 的时间语义：建议统一用 UTC 时间戳计算，并在系列上存 IANA 时区；全天事件要与具体时刻区分，先定义清楚再实现。
- 日历库的 RRULE 插件（FullCalendar/Schedule-X）用于“让组件展开事件”；但由于我们的任务要完成、改期、提醒，**建议由后端用 rrule 生成实例并写入数据库**，日历库只渲染具体实例。这样完成状态、提醒和编辑范围都可控。

### 5.3 提醒调度与通知

| 能力 | 可选方案 | 说明 |
|---|---|---|
| 周期扫描 | [croner](https://github.com/Hexagon/croner) 11.2.1 / MIT，或 `node-cron` | 应用内每分钟扫描数据库中的到期提醒；不要把提醒只放在浏览器 `setTimeout` 或内存定时器里 |
| 提醒状态/幂等 | 数据库 `reminders` 表 + 定时任务 | 用唯一约束/状态机保证只发一次；应用重启后可继续；多实例部署时需要行级锁或 leader 机制（PGlite 单进程不涉及） |
| 应用内通知 | 自研提醒中心 | 无需外部服务，P0 推荐先做；也可用浏览器 Notification API 做页面打开时的系统通知 |
| 邮件 | `nodemailer`（SMTP） | 需要用户配置 SMTP；适合作为 P1 外部渠道 |
| 浏览器推送 | [web-push](https://www.npmjs.com/package/web-push) 4.0.0 / MPL-2.0 + Service Worker + VAPID | 需要 HTTPS 和用户授权；浏览器关闭/手机可用性取决于 PWA/系统；复杂度高于邮件 |
| 日历订阅 | [ical-generator](https://www.npmjs.com/package/ical-generator) 11.1.5 / MIT（生成 VEVENT + VALARM） | 可给 Outlook/Google/Apple 提供只读订阅；适合作为补充渠道，但需要独立的签名 URL 与安全控制 |

### 5.4 架构选项

- 不建议上 Redis / BullMQ / 独立 worker：当前是单进程、PGlite 默认的自托管应用，提醒量级小，数据库 outbox + 进程内定时扫描更简单。
- 多实例场景（外部 PostgreSQL）可用数据库行锁/唯一键安全抢占提醒；以后量级上来再引入专用任务队列。

## 6. 建议的数据模型与流程

> 以下是实现建议，具体字段在动手前再评审。

### 6.1 定期任务系列 + 物化实例

新增 `recurring_task_series`（名称可再定）：

- `id / project_id / objective_id(nullable) / title / description / owner_id`
- `rrule`（RRULE 字符串）、`timezone`（IANA）、`dtstart`、`all_day`
- `reminder_offsets_minutes`（如 `[1440, 60, 0]`，可用 JSONB）
- `active`、`created_by / created_at / updated_at`

在 `work_items` 增加：

- `recurrence_series_id`（可空 FK）
- `occurrence_at`（本次实例原定发生/截止时间；不可变）
- 唯一约束 `(recurrence_series_id, occurrence_at)`：重复扫描/重启不会生成重复任务
- 完成/取消/单次改期都是普通 WorkItem 状态变化；跳过的实例保留为 `cancelled` 或标记跳过，扫描时跳过已有实例

生成策略：

1. 创建/修改系列时，用 `rrule.between(now, now + 90 天)` 生成实例；过去实例不补生成，已有实例不覆盖。
2. 每日/每次应用启动时继续补齐未来窗口。
3. 系列暂停/结束/删除时，停止生成未来实例；已有未来未完成实例的处理策略需要确认（建议默认保留并提示，或一并取消）。
4. 修改系列时默认只影响未来未完成实例；单次改期/完成作为例外保留。

### 6.2 提醒表

`reminders` 可存：

- `project_id / target_type(work_item|objective_checkin) / target_id / user_id`
- `remind_at`（下次提醒时间）、`offset_minutes`、`channel`
- `status`（pending / sent / snoozed / dismissed / cancelled）、`delivered_at`、`snoozed_until`
- `created_at / updated_at`

唯一约束用于幂等（例如 `(target_type, target_id, user_id, remind_at, offset_minutes, channel)`）。

流程：

```text
创建/修改任务或定期系列
  → 生成实例 + 计算每个实例的提醒时间
  → croner 每分钟扫描 pending 且 remind_at <= now
  → 事务内认领并标记 sent
  → 写入应用内通知 / 发送邮件或 Web Push
  → 用户完成、取消、忽略或稍后提醒 → 更新对应提醒状态
```

### 6.3 日历查询

- 新增项目范围内的日历接口，例如 `GET /api/calendar?from=&to=&scope=mine|all`，返回区间内任务、定期实例、目标检查/截止事件；查询必须在服务端按 `projectId`、日期区间、负责人/状态过滤。
- 今日页的默认周视图只取当前周；月视图取整月；不把全项目任务都拉到前端过滤。
- 事件 DTO 建议包含：`kind(work_item|objective_checkin|objective_due)`、`id`、`title`、`at`、`allDay`、`status`、`owner`、`objective/project` 关联、进度/提醒状态。

### 6.4 权限与隔离

- 所有新表带 `project_id`，所有新查询带项目范围条件；沿用当前应用层项目隔离。
- 日历能看到哪些项目成员的任务取决于项目角色：项目成员都能看项目数据；个人提醒只发给任务负责人（或明确配置的接收人）。
- 提醒的已读/忽略/稍后状态按用户区分，不影响其他成员。

## 7. 分期建议

### Phase 1（P0）：可用的日程 + 定期任务 + 应用内提醒

- 今日页嵌入 FullCalendar 周/月/日程视图；任务、目标检查、定期任务实例上日历；筛选“我的/全部”；事件点击跳转。
- 定期任务创建与编辑：rrule 预设/自定义、结束条件、时区/全天、生成实例、暂停/结束。
- 应用内提醒：每个实例按提前量生成提醒；提醒中心未读/已读/稍后提醒/忽略；逾期状态。
- 数据迁移、跨项目隔离测试、时间/时区/月底/闰年测试、E2E。

### Phase 2（P1）：外部提醒与更完整的日历交互

- 邮件或 Web Push（按确认结果二选一/都做）；用户提醒偏好。
- ICS 订阅（VEVENT + RRULE + VALARM）作为 Outlook/Google/Apple 兼容出口（可选）。
- 目标检查周期提醒、拖拽改期“仅此次/整个系列”、默认提醒设置、日历事件筛选与移动端优化。

### Phase 3（P2）：甘特图/项目排期（条件触发）

前提：先补 `plannedStartAt / plannedEndAt`（或开始时间和工期）、里程碑/依赖、任务进度语义。届时基于 [frappe-gantt](https://www.npmjs.com/package/frappe-gantt) 评估 React 封装；若许可和功能不合适，再考虑商业方案。

## 8. 需要用户确认的决策

| 决策点 | 推荐默认 | 可选 |
|---|---|---|
| 提醒渠道 | **已确认：第一阶段仅界面内显示**；外部渠道（邮件 / Web Push / ICS）后续再做 | 现在同时做邮件 / Web Push / ICS / 暂不做外部渠道 |
| 定期任务节奏 | 每天/每周/每月/每年 + 自定义间隔、结束日期/次数 | 仅预设，或还要“每 N 个工作日”等复杂规则 |
| 截止时间类型 | 支持全天和具体时刻 | 只支持全天（当前 dueAt 为当天结束） |
| 单次 vs 系列编辑 | 第一阶段先支持单次实例编辑（弹窗明确提示只影响当前一次）；系列整体编辑、暂停、跳过后续再做 | 第一阶段就要“仅此次/整个系列”完整对话框 |
| 日历默认范围 | **一屏方案**：今日页默认月视图，右侧选中日详情；原位切换周/年/日程；默认“我的”，不增加独立日历页面 | 默认全部项目成员；单独“日历”页面（不推荐） |
| 甘特图 | 暂缓，先做日历+提醒 | 现在就做（需扩开始时间/工期/依赖模型） |
| 重复任务层级 | 独立任务或目标下的一级任务 | 允许作为子任务 |

## 9. 第一阶段实现说明（2026-12-27 已完成）

### 已实现

- **今日页一屏布局**：`/today` 为“月历主视图 + 右侧当天安排栏”。右侧栏内部滚动；桌面端页面不纵向滚动，在 1600×1000、1440×900、1366×768 验证。窗口宽度 ≤980px 时退化为上下堆叠并允许页面滚动。页头为品牌化 Hero（日期胶囊、渐变主标题、三个状态 chips 与操作按钮）；整套界面的视觉规范、按钮、卡片、表格、弹窗与登录页已在 2026-12 统一升级。
- **日历**：使用 `@fullcalendar/react` 7.2.0（MIT 标准版）的 `dayGridMonth` / `timeGridWeek` / `multiMonthYear` / `listMonth` 视图，配合 `skeleton.css` 与项目自定义样式。默认月视图、周一为一周开始、默认“我负责的”，可切“项目全部”。月历格子最多展示 2 条（窗口高度 <820px 时 1 条），其余折叠为“+N 更多”；点击日期、更多或事件会联动右侧详情与编辑。
- **年视图**：今日页新增“年”标签，`multiMonthYear` 以多列卡片展示 12 个紧凑月历（宽屏 4 列、窄一些自动降到 2–3 列）。事件压缩为按类型着色的细条，悬停可看标题；点击日期仍更新右侧当天安排；切换到“月”会打开选中日期所在月份；上/下页按年切换，跨年时自动补齐定期任务实例。年视图在日历区域内滚动，页面与右侧栏保持一屏不动。
- **事件**：普通任务、定期任务实例、目标下一次检查、已完成任务和逾期任务。右侧“全部”会把逾期事项置顶；“待提醒”只筛出有到期提醒的事项。目标检查在当前阶段只作为日历事件，不单独生成提醒。
- **定期任务**：新增 `app.recurring_task_series`，`work_items` 增加 `recurrence_series_id / occurrence_at / all_day / reminder_offsets_minutes`。使用 `rrule-temporal` + `@js-temporal/polyfill` 按系列持久化的 IANA 时区生成实例；支持每天、每周（多选星期）、每月（1–31 日或最后一天）、每年；间隔 1–99；结束条件为永不、指定日期或次数。实例由后台调度器有界生成并记录 `materialized_until`；`(recurrence_series_id, occurrence_at)` 唯一约束防止重复生成。每个实例都是普通 `WorkItem`，可以独立完成、取消、改期和写工时；已删除的实例不会被调度器复活。
- **任务弹窗**：统一为“新建任务 / 编辑任务”。新建入口合并了“新建定期任务”和“新建任务”，弹窗内包含“重复”“提醒”区块；可选择所属目标或独立任务；截止时间支持“全天”（当天 23:59）或具体时刻。编辑定期实例只修改当前这一次，弹窗会明确提示。暂不支持把已有普通任务改成定期任务。
- **界面内提醒**：新增 `app.reminders`，任务或定期实例可设置多个提前量（预设 0 / 15 / 60 分钟、1 天、3 天，范围 0–43200 分钟，最多 10 个）。接收人为负责人，未分配时回退到创建人。任务完成或取消后，对应提醒会被清除；提醒按稳定键 `(work_item_id, user_id, offset_minutes)` 对账，无关字段或状态更新不会改变提醒 ID 和已读/稍后状态，仅截止时间、负责人或提前量实际变化时重置。顶部铃铛（60 秒轮询）显示到期未读数量，提醒中心提供“打开任务”“稍后 10 分钟”“知道了”；今日页右侧“当天安排”提供“打开任务”“稍后”“知道了”和“全部已读”，不直接完成任务。任务状态变更只在任务页/任务详情中由具有 `work_item:update` 的用户执行。桌面版会发送 Toast（仅标题与截止时间），不发送邮件、短信或 Web 推送。
- **接口**：`GET /api/calendar?from&to&scope`（区间最长 380 天，仅只读查询，不会触发生成实例）、`GET /api/work-items/:id`、`GET /api/reminders`、`POST /api/reminders/:id/read`、`POST /api/reminders/:id/snooze`、`POST /api/reminders/read-all`。所有接口继续在应用层按项目与角色权限校验，不使用 RLS 或第二套数据库角色。
- **迁移**：`0001_calendar_recurrence_reminders.sql` 建立日历表；`0002_integrity_remediation.sql` 增加 `materialized_until`、检查幂等键、提醒稳定唯一索引并修正外键。已有任务默认 `all_day=true`、无提醒；生成实例的 `due_at = occurrence_at`。定期任务暂不支持作为子任务。
- **测试**：新增浏览器用例 `e2e/calendar.spec.ts`（统一弹窗创建定期任务、跨周实例、年视图 12 个月与跨年实例、提醒到期、稍后/知道了/全部已读、一屏校验）；当时已有的 4 条 E2E 保持通过。临时 API 验证覆盖定期生成、月底规则、提醒生命周期、跨项目隔离与 viewer 权限。

### 与规划的差异（有意延后）

- 定期系列的“系列编辑 / 暂停 / 跳过某一次”未做，当前只支持单次实例编辑。
- 未做拖拽改期、点击空白日期新建时自动带入日期、目标检查提醒、默认提醒偏好和移动端专项优化。
- 甘特图仍暂缓，等待开始时间、工期和依赖等数据基础。

### 9.1 工业级整改后的实现变更（2026-12-28）

- **时区与 DST**：RRULE 不再使用进程本地时区。创建系列时客户端提交自身 IANA 时区（经服务端校验），服务端在缺省时回退到业务时区；系列持久化该时区，计算时先把绝对时刻转成该时区的本地墙钟时间，再交给 `rrule-temporal`，输出再转回真实 UTC 时刻；跨春季/秋季 DST 保持本地钟面时间。E2E 用 UTC 浏览器覆盖跨时区创建场景。
- **只读读取与有界调度**：`GET /api/calendar` 只读。后台调度器每 5 分钟运行一次，最多回补 30 天、预生成未来 90 天，单批最多 100 个系列；所有数据库访问经 PGlite 的 `pool.exclusive` 租约与 HTTP 串行。`materialized_until` 防止已删除实例被重新生成。viewer 或只读请求不再产生写放大。
- **关闭目标语义**：检查提交在同一事务内取消未完成的 todo/doing 任务、删除提醒、停用重复系列并写 Activity。关闭时生成的后续任务为独立任务（`objectiveId = null`）；重开不自动恢复重复系列。
- **检查幂等**：检查提交必须携带客户端 `clientRequestId`，每个目标下唯一；重试返回同一条检查、Activity 与后续任务。前端在重试期间复用同一请求 ID。
- **并发与限制**：周期任务物化、任务更新与重排使用目标行锁/事务级 advisory lock 协议；检查提交、周期生成均有跨项目集成测试。

## 10. 参考链接

- [FullCalendar React 文档](https://fullcalendar.io/docs/react) / [RRule 插件](https://fullcalendar.io/docs/rrule-plugin)
- [Schedule-X GitHub](https://github.com/schedule-x/schedule-x) / [重复事件插件](https://schedule-x.dev/docs/calendar/plugins/recurrence)
- [react-big-calendar GitHub](https://github.com/bigcalendar/react-big-calendar)
- [DayPilot for React](https://www.daypilot.org/react/)
- [rrule.js GitHub](https://github.com/jkbrzt/rrule)
- [frappe-gantt npm](https://www.npmjs.com/package/frappe-gantt) / [gantt-task-react npm](https://www.npmjs.com/package/gantt-task-react) / [wx-react-gantt npm](https://www.npmjs.com/package/wx-react-gantt)
- [croner GitHub](https://github.com/Hexagon/croner) / [web-push npm](https://www.npmjs.com/package/web-push) / [ical-generator npm](https://www.npmjs.com/package/ical-generator)
- [Outlook：创建/安排约会](https://support.microsoft.com/en-us/outlook/create-or-schedule-an-appointment) / [Outlook：添加或删除提醒](https://support.microsoft.com/en-us/outlook/calendar/add-or-delete-notifications-or-reminders-in-outlook)
