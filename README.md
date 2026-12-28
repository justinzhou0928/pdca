# PDCA 工作台

自托管、中文优先的 PDCA 目标与任务管理工具：先把结果和对齐标准写清楚，再把工作拆成任务，用周期性检查推动下一步。

当前版本为 **v2**：`Project → Objective → CheckIn / WorkItem / Comment / Activity` 模型。旧版 `items / plan_nodes / logs / reviews / actions` 及旧数据不兼容，请使用全新数据库。

## 功能

- **项目**：协作与可见性边界；支持私有项目、共享项目和成员角色。
- **目标**：每个目标是一个完整 PDCA 循环，有成功标准、负责人、检查节奏和可选关键指标。
- **任务**：可多级拆分的 WorkItem，支持状态、负责人、截止时间、排序、工时和独立任务。
- **日历与定期任务**：今日页一屏显示月历与选中日期的当天安排（可切换周/年/日程）；按 RRULE 规则生成每天/每周/每月/每年的定期任务实例。
- **界面内提醒**：任务和定期实例可设置多个提前量；顶部铃铛与当天安排栏显示到期提醒，支持稍后 10 分钟、知道了和全部已读（不发送邮件或系统推送）。
- **检查**：记录实际结果、障碍、下一步和决策；可完成并复盘、停止或重开目标；下一步可直接生成任务。
- **时间线**：人写的评论与系统自动生成的只读 Activity 分开记录。
- **视图**：今日（日历）、目标、目标详情、任务、周检查、平台管理。
- **管理与导出**：项目所有者管理成员和邀请；当前项目可在「项目设置 → 数据」导出为 JSON。
- **默认零配置数据库**：内置 PGlite，不需要安装 PostgreSQL；也支持连接外部 PostgreSQL。
- **部署形态**：开发环境由 Vite + API 两个进程组成；生产可由单个 Node 进程同时托管 API 与前端，支持 Docker Compose（默认 PGlite，或可选 PostgreSQL）。
- **Linux 首次安装向导**：全新生产实例首次启动时在浏览器中询问使用内置 PGlite 还是外部 PostgreSQL；已有数据、`DATABASE_URL` 或配置文件时自动跳过。
- **Windows 离线桌面版**：Electron 窗口内嵌同一套服务与本地 PGlite，自动本机登录；提供免安装单文件，普通用户双击即可运行，不联网即可使用。
- **自动化发布**：推送 `v*` tag 后，GitHub Actions 运行测试，构建 Windows 免安装版并推送 GHCR 镜像，成功后创建 GitHub Release。

## 技术栈

- Node.js 22+、TypeScript strict、npm workspaces
- 后端：Hono、Drizzle、Zod
- 数据库：默认 [PGlite](https://pglite.dev/) 嵌入模式；可选外部 PostgreSQL（`pg`）
- 身份：Better Auth 邮箱密码 + 可选 GitHub OAuth
- 前端：React 18、Vite、React Router、TanStack Query、FullCalendar 标准版（MIT）
- 测试：Vitest（纯领域单测）+ Playwright（浏览器流程）

## 快速开始

```bash
npm install
npm run dev
```

打开 http://127.0.0.1:5173，点击「创建账号」注册。首位注册用户自动成为平台管理员，并自动获得一个私有项目「我的项目」。

- 默认数据保存在 `data/pglite`，首次启动自动建表并迁移。
- 不需要 `.env`；需要时复制 [.env.example](.env.example) 为 `.env` 或 `.env.local`。
- 没有默认账号或密码。

### Docker Compose（Linux 服务器）

```bash
cp deploy/docker.env.example .env   # 至少设置 BETTER_AUTH_SECRET 与 BETTER_AUTH_URL
docker compose up -d --build
```

首次启动后打开 http://localhost:3000，在安装向导中选择内置 PGlite（默认）或 PostgreSQL；完成后创建第一个账号。数据保存在命名卷 `pdca-data`，数据库选择保存在同一卷的 `/data/pdca.config.json`。不想经过向导时，可在 `.env` 设置 `PDCA_SETUP=off` 直接使用内置数据库。

使用外部 PostgreSQL 时，在 `.env` 中补充 URL 安全的 `POSTGRES_PASSWORD`，改用 `docker compose -f docker-compose.postgres.yml up -d --build`；该编排直接注入 `DATABASE_URL`，不会显示向导。HTTPS、备份、升级与 systemd 部署见 [DEPLOY.md](docs/DEPLOY.md)。

### Windows 离线桌面版（免安装）

```powershell
npm install
npm run build
cd desktop
npm install
npm run dist:win
```

免安装单文件输出到 `desktop/release/PDCA-0.1.0-portable.exe`，普通用户双击即可运行，无需安装或管理员权限。桌面版使用本地 PGlite，自动登录本机账号，数据与备份说明见 [DESKTOP.md](docs/DESKTOP.md)。

推送到 `v*` tag 也会自动触发 GitHub Actions 构建并发布免安装版与 GHCR 容器镜像，触发方式与所需权限见 [RELEASE.md](docs/RELEASE.md)。

## 环境变量

加载优先级：

```text
进程环境变量  >  .env.local  >  .env
```

`.env` 适合共享默认值，`.env.local` 适合本机覆盖；两者都不提交。生产环境建议直接由 Docker Compose、systemd 或托管平台注入环境变量。

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` | 可选。设置后连接外部 PostgreSQL（优先于向导保存的配置）；不设置则使用向导选择或内置 PGlite |
| `PDCA_DATA_DIR` | 可选。内置数据库数据目录，默认 `data/pglite` |
| `PDCA_SETUP` | 可选，`auto`（默认）/ `on` / `off`。控制全新 Linux 生产实例的首次运行安装向导；`off` 跳过并直接使用 PGlite |
| `BETTER_AUTH_SECRET` | 生产环境必须设置，至少 32 字节随机串 |
| `BETTER_AUTH_URL` | 对外访问地址，如 `https://pdca.example.com` |
| `EXTRA_TRUSTED_ORIGINS` | 可选，逗号分隔的额外可信来源 |
| `HOST` / `PORT` | 可选，默认 `127.0.0.1` / `3000` |
| `PDCA_WEB_DIR` | 可选。构建后的前端目录；默认自动定位 `apps/web/dist` |
| `TZ` | 业务时区，默认 `Asia/Shanghai` |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | 可选 GitHub OAuth |

## 数据库

默认使用 PGlite（同一个 Node 进程内的嵌入式 PostgreSQL），适合单人、小团队、演示和单机部署。PGlite 只有一个连接，应用在嵌入模式下会按请求排队执行；需要更高并发、多实例或高可用时改用外部 PostgreSQL。

```dotenv
# 仓库根目录 .env.local（或 .env）
DATABASE_URL=postgresql://pdca:密码@127.0.0.1:5432/pdca
```

启动时自动迁移，也可手动执行 `npm run db:migrate`。只使用一个数据库账号；项目隔离在应用层完成，不使用数据库 RLS。两种模式共用同一份 schema、SQL 和迁移，详细说明见 [docs/DATABASE.md](docs/DATABASE.md)。

旧版 `app.items` 表或没有迁移记录的旧本地演示库会被识别并拒绝；删除旧的 `data/pglite` 后用新目录启动即可。

## 项目隔离与权限

- 角色：`owner` 管理项目与成员；`editor` 可写目标、任务、检查、评论、工时；`viewer` 只读。唯一权限矩阵在 [packages/shared/src/permissions.ts](packages/shared/src/permissions.ts)。
- 身份与数据访问：所有业务请求先确认登录，再解析当前项目及成员关系；所有业务查询都显式带 `projectId`，跨项目资源按不存在处理。
- 前端通过 `X-Project-Id` 传递当前项目；多项目必须显式选择，单项目自动选中。切换项目时清理项目相关缓存。
- 数据库仍用外键、唯一约束和 CHECK 约束保证数据完整性。

详细设计见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 账号与邀请

- 邮箱密码至少 10 个字符；可选 GitHub OAuth。
- 项目所有者添加成员时生成一次性邀请链接（7 天有效，只保存令牌哈希）。成员登录/注册后打开 `/join?token=...` 接受邀请。
- 邮箱只作为成员列表的显示标签，不用于自动授予项目权限；已加入成员调整角色不会生成新令牌。
- 当前没有邮箱验证、找回密码和邮件发送服务。如果对公网开放注册，建议在代理层限制访问，或只启用 GitHub OAuth。

## 验证

```bash
npm run typecheck       # 所有 workspace + e2e 类型检查
npm run test:coverage   # 纯领域单测与覆盖率
npm run build           # shared + server + web
npm run guard           # 文件行数、迁移编号、重复率
npm run verify          # typecheck + 单测覆盖率 + build + guard
npm run test:e2e        # Playwright，默认使用独立 PGlite 目录 data/e2e-pglite
```

E2E 默认使用本机 Chrome；CI 使用 Playwright Chromium。

## 目录

```text
apps/server/src/
  modules/       identity / access / objectives / work / calendar / timeline / insights / platform
  infra/         数据库连接与事务、HTTP、错误、验证、Actor
  db/            Drizzle schema 汇总、迁移执行器与 SQL 迁移
apps/web/src/    React 前端（features / components / lib / api）
packages/shared/ 跨端类型、权限矩阵、指标与时间工具
e2e/             Playwright 用例
docs/            文档（入口见 docs/README.md）
.github/         GitHub Actions 发布工作流
deploy/          Docker 环境变量与 Caddy 示例
Dockerfile       单进程 Web 服务器镜像
docker-compose*.yml  Linux 自托管部署编排
desktop/         Windows 离线桌面版（Electron 壳、运行时整理脚本、图标）
data/            默认运行时数据目录（gitignore）
```

## 文档索引

- [docs/README.md](docs/README.md)：文档入口
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)：产品边界、领域模型、权限、API、前端结构
- [docs/DATABASE.md](docs/DATABASE.md)：数据库方案、迁移、备份与隔离约定
- [docs/DEPLOY.md](docs/DEPLOY.md)：本地运行、生产部署、反向代理、环境变量
- [docs/DESKTOP.md](docs/DESKTOP.md)：Windows 离线桌面版、免安装单文件、数据目录、备份恢复
- [docs/RELEASE.md](docs/RELEASE.md)：tag 触发发布、Windows 免安装版、GHCR 镜像与校验
- [docs/features/calendar-recurrence-reminders.md](docs/features/calendar-recurrence-reminders.md)：日历、定期任务与提醒的需求、实现范围与分期规划
- [docs/design/prototype/index.html](docs/design/prototype/index.html)：视觉与页面原型
- [docs/design/screenshots](docs/design/screenshots)：页面截图
