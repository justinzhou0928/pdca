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

## 数据库

- 默认数据库是内置 PGlite（`data/pglite`，`PDCA_DATA_DIR` 可覆盖），不需要外部 PostgreSQL。
- PGlite 单连接的所有数据库访问都必须经 `pool.exclusive`；HTTP、后台周期任务和启动迁移共用该互斥租约。业务代码统一用 `pool.transaction`/Drizzle，禁止手写裸 `BEGIN/COMMIT`。
- 设置 `DATABASE_URL` 时使用外部 PostgreSQL；两者共用同一套 PG schema 与查询。
- 应用只有一个连接池和一个数据库账号；`apps/server/src/infra/db.ts` 负责连接，`apps/server/src/db/pg/migrate.ts` 负责迁移。
- 迁移在启动时自动执行；手动命令是 `npm run db:migrate`。迁移文件名连续编号；新约束/字段与 Drizzle 声明保持契约一致。
- 周期任务只能由有界后台调度器物化：回补不超过 30 天、未来不超过 90 天，维护 `materialized_until` 游标，不能由日历 GET 触发写入。
- 提醒按稳定键 `(work_item_id, user_id, offset_minutes)` 对账；无关字段修改不得删除重建提醒或丢失已读/稍后状态。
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
