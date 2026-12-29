# PDCA v2 — Agent 工作约定

本文件是仓库的唯一开发约定；产品阐述以代码和 `docs/ARCHITECTURE.md` 为准。旧的 v1 规格已删除。

## 不做什么

- 不恢复旧 `items / plan_nodes / logs / reviews / actions` 表、路由、页面或测试。
- 不写旧数据迁移或兼容层；v2 基线迁移只允许空库 / v2 库。
- 不再引入独立的“改进项”领域对象：它是带 `origin_check_in_id` 的 WorkItem。
- 不把系统事件写进可编辑业务表；Comment、Worklog、Activity 三类保持分离。
- 不引入数据库 RLS、双数据库角色或 `pdca_app` / `pdca_auth` 连接拆分；当前是有意简化的单连接池架构。
- 不给前端自行猜测权限按钮。能力只看 `packages/shared/src/permissions.ts`。

## 必须遵守

- Node 22+ / TypeScript strict；`noUnusedLocals`、`noUncheckedIndexedAccess` 已开启。
- 服务端模块化单体：`identity / access / objectives / work / calendar / timeline / insights / platform`。
- **项目隔离在应用层**：所有业务读写都必须经过携带 `projectId` 的服务函数；禁止只按 id 查项目内资源，跨项目一律按不存在处理。
- 业务路由必须经过当前 project 上下文；新增查询要同时补充跨项目测试。
- 写操作用例内在同一事务中完成业务写入和 Activity，失败整体回滚。
- 平台管理员只由安装令牌保护的安装流程或桌面启动令牌创建的受控流程产生；禁止恢复“首个注册用户自动成为管理员”。
- 首次安装/测试/应用接口必须携带 `X-Setup-Token`；安装令牌不得进入 URL、状态接口或日志以外的响应。
- 登录/业务请求的输入边界、同源校验、请求体上限和客户端 IP 规范化在 `app.ts`/`infra` 统一实现；不要在单个路由绕开。
- 任何新增/修改接口同时更新 `packages/shared` 类型、服务端 schema 校验、前端调用与测试。
- 单文件 ≤ 400 行，重复率阈值 1.3%（`npm run guard`）。
- 不把工时、评论、系统事件混在一个领域对象里。
- WorkItem 才是任务；父项与子项同 project、同 objective（父存在时 objective 必填），状态独立。
- 检查关闭目标后才能重开；关闭必须在一个事务内取消未完成 todo/doing 任务、删除相关提醒、停用重复系列，并写 Activity；重开不自动恢复重复系列。关闭时生成的后续任务必须是独立任务（`objectiveId = null`）。
- 检查提交必须带客户端 `clientRequestId`；服务端以唯一约束和事务内重放保证幂等。Activity、检查、后续任务同事务。
- 项目邀请必须使用一次性令牌（只存哈希、有有效期）；禁止仅凭邮箱认领或绑定成员。
- 所有权转移必须先由管理员按目标 `userId` 生成短期一次性确认令牌，由目标账号本人接受后才更换 owner；禁止按未验证邮箱直接转让。
- 不提交真实密钥。`.env.local` 被 gitignore。
- 所有用户可见文案必须进入 `apps/web/src/i18n/locales/{en,zh-CN}`，组件不写死中文/英文；服务端错误保留稳定错误码，界面按当前语言显示。日期、数字与周起始日按 locale 输出，语言不能改变内容或业务时区。
- 桌面系统通知复用 Tauri 官方通知插件，不要在 Rust 侧自造通知实现；不引入邮件服务器、邮件发送或邮件找回密码依赖。
- 功能边界：通知/提醒只负责告知、导引和提醒自身状态（打开、稍后、知道了/全部已读），不得在提醒中心、今日安排栏或系统 Toast 中直接完成任务或修改任务字段；任务完成/重开只在任务页与任务详情中由具有 `work_item:update` 权限的用户执行，服务端保持权限校验。完整边界见 `docs/features/feature-boundaries.md`。
- Windows 安装器必须保持 `currentUser`/按用户安装，不得要求管理员或提权；标准用户与便携版都必须可用。便携版运行期只写当前用户可写位置（用户数据目录、`HKCU\Software\Classes\AppUserModelId\<app-id>` 通知身份），不写 `Program Files`、`HKLM` 或系统服务。
- 桌面关闭行为：关闭主窗口（X/Alt+F4）必须隐藏到系统托盘而不是退出；只有账户菜单「退出应用」或托盘右键「退出」才停止本地服务。托盘创建失败时必须退化为关闭即退出，禁止窗口隐藏后没有恢复入口。
- 界面一致性：桌面 GUI 与 Web 共用同一套页面和顶栏（搜索 + 提醒铃铛）；桌面专属入口只放在左下角账户菜单/设置弹窗（本地数据、备份、关于、退出应用）和托盘，不恢复原生菜单栏，也不在顶栏新增桌面专属按钮。
- 桌面设置弹窗只读展示数据/日志目录，并通过受限 opener scope 打开（`$DATA/PDCA` 及其子目录；`$APPDATA` 在 Tauri 中指应用专属目录，不适用于本应用）；不得授予任意路径打开或提供删除/重置数据入口。

## 数据库

- 默认数据库是内置 PGlite（`data/pglite`，`PDCA_DATA_DIR` 可覆盖），不需要外部 PostgreSQL。
- PGlite 单连接的所有数据库访问都必须经 `pool.exclusive`；HTTP、后台周期任务和启动迁移共用该互斥租约。业务代码统一用 `pool.transaction`/Drizzle，禁止手写裸 `BEGIN/COMMIT`。
- 设置 `DATABASE_URL` 时使用外部 PostgreSQL；两者共用同一套 PG schema 与查询。
- 应用只有一个连接池和一个数据库账号；`apps/server/src/infra/db.ts` 负责连接，`apps/server/src/db/pg/migrate.ts` 负责迁移。
- 迁移在启动时自动执行；手动命令是 `npm run db:migrate`。迁移文件名连续编号；新约束/字段与 Drizzle 声明保持契约一致。
- 周期任务只能由有界后台调度器物化：回补不超过 30 天、未来不超过 90 天，维护 `materialized_until` 游标，不能由日历 GET 触发写入。
- 提醒按稳定键 `(work_item_id, user_id, offset_minutes)` 对账；无关字段修改不得删除重建提醒或丢失已读/稍后状态。
- 定期系列的编辑/停止按 objective → series 加锁。未来编辑只更新未来未完成实例的标题、描述、负责人和提醒；停止系列取消所有未完成实例、删除对应提醒并停用系列。
- 关闭目标前界面必须展示影响摘要（未完成任务数、启用的系列数）并让用户确认；服务端关闭事务语义保持不变。
- 不要重新引入 RLS/双角色；如未来要做对外多租户 SaaS，另做完整方案评审。

## 常用命令

```bash
npm run dev
npm run typecheck
npm run test:coverage
npm run test:web
npm run lint
npm run format:check
npm run build
npm run validate:config
npm run validate:version
npm run guard
npm run verify
npm run db:migrate
npm run test:e2e
```

## 关键文件

- `packages/shared/src/types.ts` — 跨端契约与 API inputs
- `packages/shared/src/permissions.ts` — 角色 → 能力矩阵
- `packages/shared/src/metrics.ts` — 指标进度与定义校验
- `apps/server/src/infra/db.ts` — 单连接池（PGlite / 外部 PostgreSQL）与事务
- `apps/server/src/db/pg/migrations/0000_initial.sql` — v2 基线 schema
- `apps/server/src/modules/objectives/checkin-service.ts` — 检查、关闭、复盘的原子用例
- `apps/server/src/modules/work/service.ts` — WorkItem 树、检查后续任务、重排
- `docs/ARCHITECTURE.md` — 架构决策、领域模型、权限与 API
- `docs/DATABASE.md` — 数据库模式、迁移与隔离约定
- `docs/DEPLOY.md` — 本地运行与生产部署
