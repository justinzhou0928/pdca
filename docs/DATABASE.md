# 数据库说明

> 适用版本：v2。v2 没有旧数据迁移或兼容层；旧 `app.items` 表与没有迁移记录的旧本地演示库会被拒绝。

## 1. 选择与运行模式

| 模式 | 触发条件 | 数据位置 | 适用场景 |
|---|---|---|---|
| 内置 PGlite（默认） | 未设置 `DATABASE_URL`，且未通过 `pdca.config.json` 选择外部数据库；全新实例可由安装向导选择 | `data/pglite`（可用 `PDCA_DATA_DIR` 修改） | 本地开发、单人、小团队、演示、单机内部部署 |
| 外部 PostgreSQL | 设置 `DATABASE_URL`，或安装向导选择 PostgreSQL 后写入 `pdca.config.json` | 外部数据库实例 | 更高并发、多实例、高可用、托管数据库 |

两种模式共用同一套 PostgreSQL 方言的 Drizzle schema、SQL 和迁移。

- 默认驱动：`drizzle-orm/pglite` + `@electric-sql/pglite`。PGlite 数据目录由应用自动创建。
- 外部模式：`pg` + `drizzle-orm/node-postgres`，连接池上限 10。
- PGlite 只有一个连接，HTTP 请求、后台周期任务和启动迁移都通过 `pool.exclusive` 的同一异步互斥租约串行执行，避免请求间事务交错；业务代码统一使用 Drizzle 事务，不手写裸 `BEGIN/COMMIT`。外部模式使用常规连接池和独立事务。
- 数据库连接、事务和原始 SQL 访问都收口在 [apps/server/src/infra/db.ts](../apps/server/src/infra/db.ts)。

### 首次运行安装向导

全新 Linux 生产实例（`NODE_ENV=production`）在没有 `DATABASE_URL`、没有已保存的 `pdca.config.json`、且 PGlite 数据目录尚未初始化时，会先启动网页安装向导，由管理员在浏览器里选择内置 PGlite 或填入 PostgreSQL 连接串。Gitea 的官方安装文档也采用同样的网页安装方式（见第 8 节参考资料）。

- 选择结果保存在 `PDCA_DATA_DIR` 父目录的 `pdca.config.json`（Docker 为 `/data/pdca.config.json`）。该文件包含数据库选择；PostgreSQL 模式下包含连接串和密码，权限应按敏感配置管理。
- 优先级：环境变量 `DATABASE_URL` > `pdca.config.json` > 已有 PGlite 数据 > 安装向导 > 默认 PGlite。已有数据或已有 `DATABASE_URL` 的老部署不会重新进入向导。
- `PDCA_SETUP=off` 可跳过向导直接使用 PGlite；`on` 可强制全新实例显示向导（用于测试）。安装向导的判定与运维说明见 [DEPLOY.md](DEPLOY.md) 第 3.3 节。
- 安装/应用接口一律要求启动日志中的 `X-Setup-Token` 或 `PDCA_SETUP_TOKEN`；全新实例若已有数据库但没有管理员，会进入只创建管理员的受保护阶段。首个普通注册用户不会再自动成为管理员。
- 向导只用于全新安装，不负责把已有 PGlite 数据自动迁移到 PostgreSQL。

### 环境变量

加载优先级固定为：

```text
进程环境变量  >  .env.local  >  .env
```

- `.env` 放共享默认配置，`.env.local` 放本机覆盖；两者都被 gitignore，只有 `.env.example` 提交到仓库。
- 解析器会去掉 UTF-8 BOM，Windows 编辑器保存的文件也能正常读取。
- 生产环境建议直接由 Docker Compose、systemd 或托管平台注入变量。

关键变量：

| 变量 | 作用 |
|---|---|
| `DATABASE_URL` | 外部 PostgreSQL 连接串，优先级最高；不设置时由 `pdca.config.json`、已有 PGlite 数据或默认 PGlite 决定 |
| `PDCA_DATA_DIR` | PGlite 数据目录；默认仓库根目录下的 `data/pglite` |
| `PDCA_SETUP` | `auto`（默认）/ `on` / `off`；全新 Linux 生产实例的首次安装向导开关 |
| `PDCA_SETUP_TOKEN` | 安装令牌；未设置时启动日志生成并打印 |
| `BETTER_AUTH_SECRET` | Better Auth 签名密钥；高熵随机值，占位符会让启动失败 |
| `BETTER_AUTH_URL` | 应用对外地址，默认 `http://127.0.0.1:3000` |
| `PDCA_TRUSTED_PROXIES` | 受信代理 CIDR，用于规范化限流客户端 IP |

## 2. Schema 概览

| Schema / 表 | 作用 |
|---|---|
| `auth.user / session / account / verification` | Better Auth 身份、会话与账号数据；`auth.user.locale` 保存界面语言偏好（迁移 `0004`） |
| `app.projects` | 项目、所有者、可见性（`private / shared`）、归档时间 |
| `app.project_members` | 项目成员、角色（`owner / editor / viewer`）、邀请令牌哈希与过期时间 |
| `app.objectives` | 目标、成功标准、指标、状态、负责人、检查节奏 |
| `app.check_ins` | 检查记录与提交时快照；`client_request_id` 在每个目标下唯一，重试返回原结果 |
| `app.work_items` | 任务、父子关系、排序、检查来源；含全天/定时、提醒设置、重复系列与实例时间 |
| `app.recurring_task_series` | 定期任务系列：RRULE、持久化 IANA 时区、开始时间、提醒设置、启用状态与 `materialized_until` 生成游标 |
| `app.reminders` | 每个任务/用户/提前量的提醒状态（`pending / read`）与提醒时间；稳定键 `(work_item_id,user_id,offset_minutes)` |
| `app.worklogs` | 工时 |
| `app.comments` | 人工评论 |
| `app.activities` | 系统 Activity，追加写入 |
| `app.admin_audit` | 平台管理员操作审计 |
| `app.project_ownership_transfers` | 24 小时一次性项目所有权转移令牌哈希、目标用户、原所有者与接受时间 |
| `app.schema_migrations` | 已应用的 SQL 迁移文件名 |

所有项目内业务表带 `project_id`，并通过外键/唯一约束/CHECK 约束保证跨项目关联与数据完整性（例如任务的 `(project_id, objective_id)` 外键）。

## 3. 项目隔离约定

当前不启用数据库 RLS，也没有 `pdca_app` / `pdca_auth` 之类的业务/认证角色拆分。隔离由应用层保证：

1. 认证接口确认当前用户。
2. 项目解析确认用户对当前 `X-Project-Id` 的成员/所有权关系。
3. 业务服务函数必须接收 `projectId`，并在每个查询/更新条件中包含 `project_id`。
4. 能力矩阵检查写权限（viewer 只读，editor 写业务，owner 管理项目/成员）。
5. 跨项目资源统一按“不存在”处理（404）；无项目权限返回 403。

维护要求：

- 新表继续带 `project_id`；如果表属于项目数据，配套的查询函数必须带项目范围条件。
- 不要绕过 service 直接用数字 id 读取项目内资源。
- 新增接口时补充“用 A 项目访问 B 项目资源必须失败”的测试。
- PGlite 模式下，所有数据库访问都必须经 `pool.exclusive`（HTTP、后台生成的内部入口已经这样做）；新增后台任务不得绕过该租约。

## 4. 迁移机制

- 迁移文件位于 [apps/server/src/db/pg/migrations](../apps/server/src/db/pg/migrations)，命名为 `NNNN_描述.sql`（从 `0000` 连续编号）。
- `npm run dev` / `npm start` 启动时会自动执行未应用的迁移；也可以手动运行 `npm run db:migrate`。生产运行时（Docker 镜像只有 `dist`、没有 `tsx` 与源码）改用 `npm run db:migrate:dist`，即 `node apps/server/dist/db/pg/migrate-cli.js`；Docker Compose 用 `docker compose exec pdca npm run db:migrate:dist`。手动命令与启动路径使用同一数据库选择顺序：`DATABASE_URL` → 安装向导写入的 `pdca.config.json` → 内置 PGlite；尚未配置时失败退出而不是静默创建另一套 PGlite。
- 迁移器在 [apps/server/src/db/pg/migrate.ts](../apps/server/src/db/pg/migrate.ts)：
   - 使用 PostgreSQL advisory lock，并在 PGlite 启动路径额外由 `pool.exclusive` 保护，避免多个实例同时迁移；
  - 每个文件在独立事务中执行，成功后把文件名写入 `app.schema_migrations`；
  - 检测到旧版 `app.items` 表，或存在 `app.objectives` 但没有 `schema_migrations` 的旧演示库时，直接报错并拒绝迁移；
  - 基线迁移为 `0000_initial.sql`，包含 schema、表、索引、约束与邀请令牌字段。
- `npm run guard` 会检查迁移文件编号连续性。
- 新增迁移时只新增文件，不要修改已应用的迁移；已有用户的数据目录会按文件名增量执行。

重置本地 PGlite：停止应用，删除数据目录（默认 `data/pglite`），重新启动即可得到空库。旧版本地演示库也会被迁移器识别并提示处理。

## 5. 备份、恢复与迁移

### 内置 PGlite

- 停止应用后，备份整个 `PDCA_DATA_DIR`（默认 `data/pglite`）。如果通过安装向导保存过 `pdca.config.json`（默认在其父目录，Docker 为 `/data/pdca.config.json`），也要与数据一起备份；恢复时一起放回，否则数据库选择可能丢失。
- 不要把数据目录放在网络文件系统上，也不要让多个实例共享同一目录。
- 恢复时先停止应用，替换数据目录后启动；应用会自动检查并执行尚未应用的迁移。

### 外部 PostgreSQL

- 使用 `pg_dump` / `pg_restore` 或托管服务的备份/快照功能。
- 升级前先备份；应用启动时会自动迁移，也可以用有建表权限的账号先运行 `npm run db:migrate`（Docker：`docker compose exec pdca npm run db:migrate:dist`）。
- 自动迁移需要数据库账号具备创建 schema/表和写入迁移表的权限；如果账号只有 DML 权限，需要先由管理员执行迁移。

### 从 PGlite 切到外部 PostgreSQL

两种模式表结构一致，但没有内置的全库搬运工具：`/api/export` 现在带 `schemaVersion`，导出当前项目的成员、目标、任务、检查、评论、工时、动态、重复系列和提醒（不导出邀请令牌哈希、账号密码和其他项目）。它不是整库恢复工具；切换存储前请尽早确定运行模式，如已有数据需要迁移，请先停服并设计校验过的导入流程。

## 6. 邀请令牌存储

`app.project_members` 额外保存：

- `invite_token_hash`：一次性令牌的 SHA-256 哈希（唯一索引，明文只在生成时返回一次）；
- `invite_expires_at`：过期时间（默认生成后 7 天）。

接受邀请时在事务中校验哈希、有效期、成员状态与项目可见性，然后绑定 `user_id` 并清空令牌字段。邮箱字段只用于显示，不作为自动授权依据。

## 7. 方案取舍记录

- **为什么默认 PGlite**：无需安装数据库、与外部 PostgreSQL 同方言，表结构、Drizzle 查询和事务代码可以共用；迁移和权限逻辑只有一套。
- **为什么不用 RLS / 双数据库角色**：当前是小团队自托管工具，应用层项目范围 + 成员/能力检查已满足需求；双角色、RLS、授权脚本和启动所有权校验使排查与维护成本过高。未来如果做成对外多租户 SaaS，再重新评估数据库层隔离。
- **为什么不默认 SQLite**：现有 schema 依赖 PostgreSQL 类型与语法（`uuid / jsonb / timestamptz / ilike / for update`），切换需要另一套 schema、迁移和事务写法，且 SQLite 没有 RLS。
- **为什么不用 embedded-postgres**：真实 PostgreSQL 二进制打包体积大（Windows x64 解压约 115 MB，macOS arm64 约 353 MB）、需要管理独立进程，且其保留真实角色的价值在当前简化方案中不需要。
- **PGlite 的边界**：单连接、同进程；需要多实例/更高并发/高可用时使用外部 PostgreSQL。

## 8. 参考资料

- [PGlite 文档](https://pglite.dev/docs/about) / [从 PGlite 迁移到服务端 PostgreSQL](https://pglite.dev/docs/moving-to-cloud-postgres)
- [Gitea 数据库准备](https://docs.gitea.com/installation/database-prep/)
- [Gitea 从二进制安装](https://docs.gitea.com/installation/install-from-binary/)（说明首次启动使用 Web 安装程序，可预写 `app.ini` 跳过）
- [Gitea Docker 安装](https://docs.gitea.com/installation/install-with-docker/)（说明在浏览器完成安装向导）
- [Vaultwarden 环境配置](https://github.com/dani-garcia/vaultwarden/blob/main/.env.template)
- [Paperless-ngx 数据库配置](https://docs.paperless-ngx.com/configuration/#database)
- [Plane 自托管架构](https://developers.plane.so/self-hosting/methods/docker-compose)
- [Payload 多租户插件](https://payloadcms.com/docs/plugins/multi-tenant)
- [Better Auth Organization 插件](https://better-auth.com/docs/plugins/organization)
