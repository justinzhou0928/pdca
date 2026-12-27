# 数据库方案决策记录

> 状态：**已采纳并实现（2026-12-27）**。本文记录最终简化方案、取舍和调研依据。

## 1. 最终方案

**一个进程、一个数据库、一个应用账号、一套应用层项目隔离。**

- 默认使用 **PGlite**：应用内置的嵌入式 PostgreSQL，数据放在 `data/pglite`；不需要安装数据库，也不需要 Docker。
- 设置 `DATABASE_URL` 时改用**外部 PostgreSQL**；表结构、SQL 和业务代码不变。
- 登录、成员解析和业务查询共用一个连接池；**不使用 RLS，不拆分 `pdca_app` / `pdca_auth` 两个角色**。
- 项目隔离放在应用代码：每个请求确认登录与项目成员关系；所有业务查询都带 `projectId`；跨项目按不存在处理。
- 项目邀请改为**一次性令牌链接**（只保存哈希，7 天有效），不再按邮箱自动认领/授予成员权限。

## 2. 为什么这样取舍

之前的方案在应用权限之上又叠加了数据库 RLS、两个数据库角色、两套连接池、最小权限授权和启动所有权校验，还给本地运行准备了 PGlite socket 转发与串行化包装。对现在的产品阶段（小团队自托管 PDCA 工具、正在重构、尚无生产数据）而言，这些是过度设计：

- 出问题时排查链路长（应用权限、角色、RLS 策略、连接池上下文）；
- 数据库选型被 RLS 绑死，想换 SQLite / 其他嵌入式库成本很高；
- 用户没有 PostgreSQL，却被要求理解 `pdca_app` / `pdca_auth` 和手工授权。

代价是项目隔离从“数据库强制隔离”变成“应用代码保证”。缓解措施：

1. 业务服务函数签名必须带 `projectId`，服务内部所有查询显式过滤 `projectId`；
2. 跨项目读写统一 404；
3. 关键流程由 E2E 和手工 API 验证覆盖；以后如果做对外多租户 SaaS，再重新评估加回数据库层隔离。

## 3. 为什么不是 SQLite / embedded-postgres

- **SQLite**：当前 6 个模块都是 `drizzle-orm/pg-core`，使用了 `uuid / jsonb / timestamptz / ilike / for("update")`；换 SQLite 需要另一套 schema、迁移和事务写法，且没有 RLS，仍要做应用层隔离。PGlite 与外部 PostgreSQL 同方言，切换成本更低。
- **embedded-postgres**：本机实测能启动真实 PostgreSQL 19（Windows x64），但 Windows 平台二进制约 115 MB、macOS arm64 约 353 MB，且是 beta 包、需要管理独立进程。它最大的价值是保留真实角色/RLS；简化后不再需要这部分，因此不作为默认依赖。
- **PGlite 的限制**：只有单个连接，请求会排队；适合单机/小团队/演示。需要高并发、多实例或高可用时改用外部 PostgreSQL。

## 4. 开源项目参考

| 项目 | 做法 | 参考意义 |
|---|---|---|
| [Gitea](https://docs.gitea.com/installation/database-prep/) | SQLite 免配置；同时支持 PostgreSQL / MySQL / MSSQL；官方警告切换数据库可能失败、增长后避免 SQLite | 小工具默认单文件可行；多后端有长期成本 |
| [Vaultwarden](https://github.com/dani-garcia/vaultwarden/blob/main/.env.template) | 默认 SQLite，PostgreSQL / MySQL 通过 `DATABASE_URL` 可选 | “自带默认 + 外部库可选”的常见形态 |
| [Paperless-ngx](https://docs.paperless-ngx.com/configuration/#database) | 默认 SQLite；多用户/高吞吐推荐 PostgreSQL | 小型默认与多用户推荐分层 |
| [Plane](https://developers.plane.so/self-hosting/methods/docker-compose) | Docker Compose 自带 PostgreSQL；生产建议外部库 | 自带数据库可以体现在部署层 |
| [Payload 多租户插件](https://unpkg.com/@payloadcms/plugin-multi-tenant/README.md) | 给集合加 `tenant` 字段，把租户访问约束合并进 access control | 应用层多租户隔离的标准实现形态 |
| [Better Auth Organization](https://better-auth.com/docs/plugins/organization) | organization / member / invitation / role；数据库由适配器选择 | 身份与成员管理可复用；不解决业务数据隔离 |
| [PGlite 文档](https://pglite.dev/docs/moving-to-cloud-postgres) | 单连接；本地开发/测试使用，需要多连接/共享存储时迁移到服务端 PostgreSQL | 默认 PGlite 的能力边界 |
| [SQLite WAL](https://www.sqlite.org/wal.html) / [Appropriate Uses](https://www.sqlite.org/whentouse.html) | SQLite 单写者、WAL 不适用于网络文件系统 | SQLite 的并发边界 |

## 5. 实现落点

- `apps/server/src/infra/db.ts`：单连接池；无 `DATABASE_URL` 时通过 PGlite 的 node-postgres 适配器创建，`max=1`，请求自动排队。
- `apps/server/src/db/pg/migrate.ts`：启动时自动迁移，使用 advisory lock；拒绝旧 v1 表和无迁移记录的旧本地演示库。
- 所有业务服务与 DTO 查询显式带 `projectId`；`withTransaction` 只负责事务，不再设置数据库上下文。
- `apps/server/src/modules/access/service.ts`：邀请令牌生成、哈希、过期和接受逻辑。
- 已移除：`grants.ts`、`scripts/dev-embedded.mjs`、`pdca_app` / `pdca_auth` 逻辑、RLS 策略、双连接池与相关脚本。
- E2E 默认使用独立的 `data/e2e-pglite`，无需外部 PostgreSQL。
