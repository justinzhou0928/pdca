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
- 任何新增/修改接口同时更新 `packages/shared` 类型、服务端 schema 校验、前端调用与测试。
- 单文件 ≤ 400 行，重复率阈值 1.3%（`npm run guard`）。
- 不把工时、评论、系统事件混在一个领域对象里。
- WorkItem 才是任务；父项与子项同 project、同 objective（父存在时 objective 必填），状态独立。
- 检查关闭目标后才能重开；重开写 Activity 并排下一次检查。
- 项目邀请必须使用一次性令牌（只存哈希、有有效期）；禁止仅凭邮箱认领或绑定成员。
- 不提交真实密钥。`.env.local` 被 gitignore。

## 数据库

- 默认数据库是内置 PGlite（`data/pglite`，`PDCA_DATA_DIR` 可覆盖），不需要外部 PostgreSQL。
- 设置 `DATABASE_URL` 时使用外部 PostgreSQL；两者共用同一套 PG schema 与查询。
- 应用只有一个连接池和一个数据库账号；`apps/server/src/infra/db.ts` 负责连接，`apps/server/src/db/pg/migrate.ts` 负责迁移。
- 迁移在启动时自动执行；手动命令是 `npm run db:migrate`。
- 不要重新引入 RLS/双角色；如未来要做对外多租户 SaaS，另做完整方案评审。

## 常用命令

```bash
npm run dev
npm run typecheck
npm run test:coverage
npm run build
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
