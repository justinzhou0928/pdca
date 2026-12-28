# 部署说明

> 适用版本：v2。旧版数据表或没有迁移记录的旧本地演示库会被拒绝，不能直接在本项目上就地升级旧数据。

## 1. 环境要求

- Node.js 22+
- npm（使用仓库根目录的 npm workspaces）
- 没有 PostgreSQL 也可以运行（默认内置 PGlite）
- 可选：Docker 与 Docker Compose（用于 Linux 服务器部署，见第 3.2 节）
- 浏览器端使用现代浏览器；本地 E2E 需要本机 Chrome（CI 环境使用 Playwright Chromium）

## 2. 本地运行

```bash
npm install
npm run dev
```

- Web：http://127.0.0.1:5173
- API：http://127.0.0.1:3000（Vite 会把 `/api` 代理到 3000）
- 默认使用内置 PGlite，数据目录 `data/pglite`；首次启动自动建表和迁移
- 打开 Web 后点击「创建账号」；**首位注册用户自动成为平台管理员**
- 没有默认演示账号或密码

不需要任何配置文件即可启动。需要自定义时，可把 [.env.example](../.env.example) 复制为 `.env` 或 `.env.local`。

重置本地数据：停止服务，删除 `data/pglite`，然后重新启动。

## 3. 生产构建与启动

```bash
npm ci
npm run build
npm start
```

- 生产入口：`apps/server/dist/index.js`（由 `npm start` 启动），先构建 `packages/shared`、`apps/server`、`apps/web`。
- API、内置数据库与前端静态文件运行在同一个 Node 进程内；默认监听 `127.0.0.1:3000`，可通过 `HOST` / `PORT` 修改。
- 前端构建产物位于 `apps/web/dist`，由 API 进程直接托管（自动识别并支持 SPA 路由回退）；也可用 `PDCA_WEB_DIR` 指向其他静态目录。不再需要单独用 nginx 托管前端。
- 启动时自动执行未应用的数据库迁移；需要预迁移或排查时可手动运行 `npm run db:migrate`。
- 进程收到 `SIGINT` / `SIGTERM` 后会优雅停止 HTTP 服务并关闭数据库连接。

### 3.1 直接部署（systemd）

一个 systemd 示例：

```ini
[Unit]
Description=PDCA Workbench
After=network.target

[Service]
WorkingDirectory=/srv/pdca
ExecStart=/usr/bin/npm start
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=3000
Environment=BETTER_AUTH_URL=https://pdca.example.com
Environment=BETTER_AUTH_SECRET=请在服务器上替换为至少32字节的随机串
# 可选：Environment=DATABASE_URL=postgresql://...
# 可选：Environment=PDCA_DATA_DIR=/var/lib/pdca/pglite
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

（以实际 Node/npm 路径和目录为准。）

### 3.2 Docker Compose（推荐用于 Linux 服务器）

仓库提供单进程镜像：同一个 Node 进程同时提供 API 与构建后的前端。

```bash
# 1) 准备环境变量
cp deploy/docker.env.example .env
# 编辑 .env：至少修改 BETTER_AUTH_SECRET；把 BETTER_AUTH_URL 改成你的访问地址

# 2) 构建并启动（默认使用内置 PGlite，数据保存在命名卷 pdca-data）
docker compose up -d --build

# 3) 查看状态与日志
docker compose ps
docker compose logs -f pdca
```

- 首次启动且数据卷为空时，打开 http://localhost:3000 会进入数据库安装向导（见第 3.3 节）；完成后按页面提示注册首个账号。
- 默认只把端口映射到本机 `127.0.0.1:3000`；对外提供 HTTPS 请配置反向代理（见第 6 节和 `deploy/Caddyfile.example`）。需要调整宿主机端口时在 `.env` 中设置 `PDCA_PORT`。
- 容器内以非 root 用户运行；PGlite 数据目录为 `/data/pglite`，映射到命名卷 `/data`。
- 升级：`git pull && docker compose up -d --build`。启动时自动执行迁移。
- 备份（先停服，保证 PGlite 文件一致）：
  ```bash
  backup="backups/pglite-$(date +%F)"
  mkdir -p "$backup"
  docker compose stop pdca
  docker compose cp pdca:/data/pglite "$backup/pglite"
  docker compose cp pdca:/data/pdca.config.json "$backup/pdca.config.json" || true
  docker compose start pdca
  ```
  恢复时反向操作：停服后把备份中的 `pglite` 复制回容器 `/data/pglite`；如果备份包含 `pdca.config.json`，一并复制回 `/data/pdca.config.json`，再启动。通过向导完成的安装依赖该文件记住数据库选择，必须与数据成对备份；旧版本没有该文件时可忽略。
- **外部 PostgreSQL**（团队、并发更高）：
  ```bash
  # 在 .env 中再设置 URL 安全的 POSTGRES_PASSWORD
  docker compose -f docker-compose.postgres.yml up -d --build
  docker compose -f docker-compose.postgres.yml exec -T db pg_dump -U pdca pdca > pdca-$(date +%F).sql
  ```
  该文件会同时启动 `postgres:16-alpine` 和 PDCA；应用通过内部网络 `db:5432` 连接，数据保存在命名卷 `pdca-pgdata`。首次启动时应用自动建表与迁移。PGlite 与 PostgreSQL 之间没有内置全量迁移工具，切换前请先自行迁移数据。
- Dockerfile、Compose 文件和示例环境变量都在仓库根目录与 `deploy/` 中；镜像不包含反向代理，TLS 终止由 Caddy / nginx / Traefik 等提供。
- 推送 `v*` tag 后，GitHub Actions 会自动构建并推送镜像到 GHCR，见 [发布与 CI/CD](RELEASE.md)。

### 3.3 首次运行安装向导（Linux 自托管）

参考 Gitea 的网页安装方式：全新 Linux 生产实例第一次启动时，不直接假设数据库，而是在浏览器里让管理员选择「内置 PGlite」或「外部 PostgreSQL」。这比终端问答更适合 SSH 服务器和无交互终端的 Docker。

打开 `http://<服务器地址>:<端口>/` 会看到安装向导：

- **内置数据库 PGlite（默认）**：零配置；点击保存后创建 PGlite 数据目录并执行迁移。
- **外部 PostgreSQL**：填写 `postgresql://用户名:密码@主机:端口/数据库名`，可先点「测试连接」。连接和建表权限验证通过后执行迁移并保存选择。
- 保存成功后自动切换到登录页；创建的第一个账号成为平台管理员。

出现向导的条件（同时满足，且未显式关闭）：

- 运行平台是 Linux，且 `NODE_ENV=production`，不是桌面版；
- 没有设置环境变量 `DATABASE_URL`；
- 没有保存过数据库配置文件 `pdca.config.json`；
- PGlite 数据目录里没有已有的 `PG_VERSION`（也就是全新的数据目录）。

数据库选择优先级：

```text
环境变量 DATABASE_URL  >  pdca.config.json  >  已有 PGlite 数据  >  安装向导  >  默认 PGlite
```

- **已有部署不受影响**：旧版本已经初始化过 PGlite（目录内存在 `PG_VERSION`）或设置了 `DATABASE_URL` 时不会出现向导，自动沿用原数据库。
- **配置文件位置**：默认是 `PDCA_DATA_DIR` 的父目录下的 `pdca.config.json`。例如 Docker 中 `PDCA_DATA_DIR=/data/pglite` 时是 `/data/pdca.config.json`；裸机默认是 `data/pdca.config.json`。它记录 `version: 1` 与 `database.type`；选择 PostgreSQL 时还保存带密码的连接串。文件权限设置为仅运行用户可读写（POSIX 下 `0600`），请与数据一起备份，不要提交到 Git。
- **绕过向导**：在 `.env` 设置 `PDCA_SETUP=off` 可直接使用 PGlite（适合自动化部署）；预填 `DATABASE_URL` 则直接连接 PostgreSQL。`PDCA_SETUP=on` 会在 Linux/Windows 的全新实例上强制开启向导，主要用于测试；已有配置或已有数据时仍会跳过。
- **默认 Compose**：新数据卷启动后显示向导；若不想经过向导，在 `.env` 设置 `PDCA_SETUP=off`。`docker-compose.postgres.yml` 已注入 `DATABASE_URL`，因此直接启动 PostgreSQL，不显示向导。
- **不自动迁移已有数据**：向导只用于全新安装。已经使用 PGlite 的实例不会再次弹窗；切换数据库需要自行导出/迁移数据并调整配置，PGlite 与 PostgreSQL 之间没有内置全量迁移工具。
- **安全提示**：安装向导完成前无需登录。这期间请只通过可信网络访问（默认 Compose 仅映射到 `127.0.0.1`，可配合 SSH 隧道）；不要在公网无访问控制的环境下把未完成初始化的实例暴露出去。写入接口会拒绝跨来源的浏览器请求，服务端也会记录初始化结果；初始化成功后安装接口随即失效。

## 4. 数据库部署

### 4.1 内置 PGlite（默认）

- 无需安装数据库；数据保存为应用进程本地目录（默认 `data/pglite`，可用 `PDCA_DATA_DIR` 指定）。
- 只适合单个应用实例访问同一数据目录；不要把 PGlite 目录放在网络文件系统上，也不要多个实例共享。
- PGlite 只有一个连接，同一进程内的请求按顺序排队；需要更高并发、多实例或高可用时改用外部 PostgreSQL。
- 数据目录权限应限制给运行应用的系统用户；备份方法是停服后复制整个目录。

### 4.2 外部 PostgreSQL

1. 准备空数据库（建议 PostgreSQL 14+；用户需要有在目标库创建 schema/表的权限，通常使用库属主账号）。
2. 设置单连接串：

```dotenv
DATABASE_URL=postgresql://pdca:密码@host:5432/pdca
```

3. 启动应用（自动迁移）或先运行：

```bash
npm run db:migrate
```

- 只使用一个数据库账号，不需要额外的业务/认证角色，也不使用 RLS。
- 迁移使用 advisory lock，多个实例同时启动时只有一个实例执行迁移；已有迁移会按 `app.schema_migrations` 跳过。
- 如果运行账号只有 DML 权限，请由管理员账号预先执行 `npm run db:migrate`，否则应用启动时的自动迁移会失败。
- `/api/export` 只导出当前项目的业务数据，不包含账号、成员或其他项目；没有内置的 PGlite → PostgreSQL 全量迁移工具。

### 4.3 旧数据

- 检测到旧版 `app.items` 会拒绝启动；检测到有 `app.objectives` 但没有 `app.schema_migrations` 的旧演示库也会拒绝并提示删除 `data/pglite`。
- 请使用全新数据库；不要依赖旧 `items / plan_nodes / logs / reviews / actions` 数据。

## 5. 环境变量

加载优先级：

```text
进程环境变量  >  .env.local  >  .env
```

`.env` 放共享默认值，`.env.local` 放本机覆盖；两者都不提交，只有 `.env.example` 提交到仓库。应用会去除文件开头的 UTF-8 BOM。生产环境推荐直接由 Docker Compose、systemd 或托管平台注入环境变量。

| 变量 | 必需 | 说明 |
|---|---|---|
| `DATABASE_URL` | 否 | 外部 PostgreSQL 连接串，优先级最高；不设置时由 `pdca.config.json`（安装向导可能写入 PostgreSQL 连接）、已有 PGlite 数据或默认 PGlite 决定 |
| `PDCA_DATA_DIR` | 否 | PGlite 数据目录，默认 `data/pglite` |
| `BETTER_AUTH_SECRET` | 生产必需 | Better Auth 签名密钥，至少 32 字节随机串 |
| `BETTER_AUTH_URL` | 生产建议 | 对外访问地址，如 `https://pdca.example.com` |
| `EXTRA_TRUSTED_ORIGINS` | 否 | 逗号分隔的额外可信来源 |
| `HOST` / `PORT` | 否 | 监听地址/端口，默认 `127.0.0.1` / `3000` |
| `PDCA_WEB_DIR` | 否 | 前端构建产物目录；默认自动定位 `apps/web/dist` |
| `PDCA_SETUP` | 否 | `auto`（默认）/ `on` / `off`；Linux 生产实例首次启动的数据库安装向导开关 |
| `TZ` | 否 | 业务时区，默认 `Asia/Shanghai` |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | 否 | 配置后启用 GitHub OAuth |
| `NODE_ENV` | 否 | 生产环境设为 `production` |

GitHub OAuth 回调地址：`<BETTER_AUTH_URL>/api/auth/callback/github`。

## 6. 前端与反向代理

应用自身已托管前端与 API，二者同源，没有 CORS 配置；推荐由反向代理终止 TLS 并把所有路径转发到应用端口。Caddy 示例见 `deploy/Caddyfile.example`：

```caddyfile
pdca.example.com {
  encode zstd gzip
  reverse_proxy 127.0.0.1:3000
}
```

nginx 等价示例：

```nginx
server {
    listen 443 ssl;
    server_name pdca.example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

- 应用的 `/assets/*` 带有一年的不可变缓存头；`index.html` 与未知页面路由不缓存。
- 高流量部署可以额外让 nginx/Caddy 缓存或直接托管静态资源；但 API、`/api/auth` 与页面路由仍应由应用处理，保持同一域名即可。
- 生产必须使用 HTTPS，并把 `BETTER_AUTH_URL` 设为对外地址。
- 应用默认只监听 `127.0.0.1`；需要直接暴露时可设 `HOST=0.0.0.0`，但推荐放在反向代理后面。
- 健康检查：`GET /api/health` 正常时返回 `{ status: "ok", time, database }`；处于首次安装向导期间返回 HTTP 200 与 `{ status: "setup_required", setupRequired: true }`，便于容器保持运行等待管理员完成向导。`GET /api/setup/status` 返回 `{ setupRequired, desktop }`，可用于区分安装模式与桌面运行模式。
- 代理层负责 HTTPS、访问限制、限流与请求日志。

## 7. 账号、邀请与安全

- 邮箱密码至少 10 个字符；可选 GitHub OAuth。
- 首位注册用户自动成为平台管理员；请在生产首次启动后立即注册并保护好该账号。
- 项目邀请使用一次性令牌链接（7 天有效、只保存哈希、只能使用一次）；邮箱只是显示标签，不会按邮箱自动授权。
- 当前没有邮箱验证、找回密码或邮件发送服务。如果对公网开放注册，请通过代理层限制访问，或只启用 GitHub OAuth；不建议在无访问控制的情况下公开注册入口。
- 平台管理员可以查看全局用户/项目元数据、归档/恢复项目、转移项目所有者并查看审计日志，请谨慎分配首位管理员账号。
- `BETTER_AUTH_SECRET` 必须使用随机值且不能提交到仓库；`.env` / `.env.local` 已被 gitignore。

## 8. 备份与升级

- **外部 PostgreSQL**：用 `pg_dump` / `pg_restore` 或托管服务快照备份；升级前先备份。
- **内置 PGlite**：停止应用后备份整个 `PDCA_DATA_DIR`；如果通过安装向导保存过 `pdca.config.json`（默认在其父目录），也要一并备份，恢复时一起放回。恢复时先停服再替换。
- Docker Compose 的备份命令见第 3.2 节；使用外部 PostgreSQL 时优先使用 `pg_dump`。
- 升级流程：备份 → 更新代码 → `npm ci` → `npm run build` → 重启；启动时自动执行新增迁移。
- 应用没有内置数据导入工具；从 PGlite 切到外部 PostgreSQL 前请先规划数据迁移。

## 9. 验证

```bash
npm run verify      # typecheck + 纯领域测试覆盖率 + build + guard
npm run test:e2e    # Playwright；默认使用独立 PGlite 目录 data/e2e-pglite，无需外部数据库
```

E2E 默认使用本机 Chrome；CI 环境使用 Playwright Chromium。测试数据目录 `data/e2e-pglite` 与正式数据目录分离，每次 E2E 运行开始前会重置。

## 10. 已知限制与风险

- 应用是单进程单体；PGlite 数据目录不能被多个实例共享。
- 没有数据库 RLS 或独立数据库角色；项目隔离依赖应用层服务函数中的 `projectId` 条件。新增接口必须遵守 [架构说明](ARCHITECTURE.md) 与 [数据库说明](DATABASE.md) 的约束。
- 没有实时通知、邮件发送、找回密码、评论编辑/删除、任务删除接口。
- 仓库提供 Dockerfile 与 Compose 文件，但不包含带 TLS 的反向代理；请由部署环境提供 HTTPS 终止（Caddy / nginx / Traefik 等）与进程守护。
