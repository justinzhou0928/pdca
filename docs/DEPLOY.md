# 部署说明

> 适用版本：v2。旧版数据表或没有迁移记录的旧本地演示库会被拒绝，不能直接在本项目上就地升级旧数据。

## 1. 环境要求

- Node.js 22.12+（仓库用 `.node-version` 固定 22.24.0，CI 使用同一版本）
- npm（使用仓库根目录的 npm workspaces）
- 没有 PostgreSQL 也可以运行（默认内置 PGlite）
- 可选：Docker 与 Docker Compose（用于 Linux 服务器部署，见第 3.2 节）
- 浏览器端使用现代浏览器；本地 E2E 需要本机 Chrome（CI 环境使用 Playwright Chromium）

## 2. 本地运行

```bash
npm ci
npm run dev
```

- Web：http://127.0.0.1:5173
- API：http://127.0.0.1:3000（Vite 会把 `/api` 代理到 3000）
- 默认使用内置 PGlite，数据目录 `data/pglite`；首次启动自动建表和迁移
- 首次打开 Web 会进入安装向导；管理员必须输入服务端启动日志中的一次性安装令牌并显式创建，不能通过“先注册”取得管理员
- 没有默认演示账号或密码

本地开发脚本会显式设置 `PDCA_INSECURE_DEV=1`，允许使用仅限本机的开发密钥。生产入口默认拒绝降级：必须提供高熵 `BETTER_AUTH_SECRET` 并显式通过 `NODE_ENV=production` 启动。需要自定义时，可把 [.env.example](../.env.example) 复制为 `.env` 或 `.env.local`，但不要提交真实密钥。

重置本地数据：停止服务，删除 `data/pglite`，然后重新启动。

## 3. 生产构建与启动

```bash
npm ci
npm run build
npm start
```

- 启动前必须设置高熵 `BETTER_AUTH_SECRET`；可直接从 `openssl rand -hex 32` 生成。模板占位符、短密钥和低熵值都会让进程在监听前退出。
- 全新实例还需要安装令牌：未设置 `PDCA_SETUP_TOKEN` 时进程会在日志打印本次令牌，否则使用环境变量中的值。
- 生产入口：`apps/server/dist/index.js`（由 `npm start` 启动），先构建 `packages/shared`、`apps/server`、`apps/web`。
- API、内置数据库与前端静态文件运行在同一个 Node 进程内；默认监听 `127.0.0.1:3000`，可通过 `HOST` / `PORT` 修改。
- 前端构建产物位于 `apps/web/dist`，由 API 进程直接托管（自动识别并支持 SPA 路由回退）；也可用 `PDCA_WEB_DIR` 指向其他静态目录。不再需要单独用 nginx 托管前端。
- 启动时自动执行未应用的数据库迁移；需要预迁移或排查时可手动运行 `npm run db:migrate`（依赖仓库根目录已执行 `npm ci`，否则先报 `tsx: not found`）。生产运行时没有 devDependencies（例如 Docker 运行时镜像里只有 `dist`）时改用 `npm run db:migrate:dist`，等价于 `node apps/server/dist/db/pg/migrate-cli.js`。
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
# 可选：Environment=DATABASE_URL=postgresql://...
# 可选：Environment=PDCA_DATA_DIR=/var/lib/pdca/pglite
Restart=on-failure
EnvironmentFile=/etc/pdca/pdca.env

[Install]
WantedBy=multi-user.target
```

（以实际 Node/npm 路径和目录为准；`/etc/pdca/pdca.env` 应为 root 所有、权限 0600，内含高熵 `BETTER_AUTH_SECRET` 等配置，不要把密钥写进公开的 unit 文件。）

### 3.2 Docker Compose（推荐用于 Linux 服务器）

仓库提供单进程镜像：同一个 Node 进程同时提供 API 与构建后的前端。

```bash
# 1) 准备环境变量：生成高熵密钥（模板占位符会让进程拒绝启动）
cp deploy/docker.env.example .env
sed -i "s|^BETTER_AUTH_SECRET=.*|BETTER_AUTH_SECRET=$(openssl rand -hex 32)|" .env
# 有 HTTPS 域名时，把对外地址写进 BETTER_AUTH_URL：
#   sed -i 's|^BETTER_AUTH_URL=.*|BETTER_AUTH_URL=https://pdca.example.com|' .env
# 暂时只能 http://<内网IP> 访问（无 HTTPS）时，保留 BETTER_AUTH_URL 默认值并追加来源：
#   echo 'EXTRA_TRUSTED_ORIGINS=http://<内网IP>' >> .env

# 2) 构建并启动（默认使用内置 PGlite，数据保存在命名卷 pdca-data）
docker compose up -d --build

# 3) 查看状态与日志（全新实例的安装令牌打印在日志里）
docker compose ps
docker compose logs -f pdca
```

- 首次启动且数据卷为空时，打开 http://localhost:3000 会进入受保护的安装向导（见第 3.3 节）。先在 `docker compose logs pdca` 中读取本次安装令牌，再选择数据库并显式创建平台管理员。
- 默认只把端口映射到本机 `127.0.0.1:3000`；对外提供 HTTPS 请配置反向代理（见第 6 节和 `deploy/Caddyfile.example`）。需要调整宿主机端口时在 `.env` 中设置 `PDCA_PORT`。
- 容器内以非 root 用户运行；PGlite 数据目录为 `/data/pglite`，映射到命名卷 `/data`。
- 升级：`git pull && docker compose up -d --build`。构建阶段完成 `npm ci` 与 `npm run build`，新容器启动时自动执行迁移。
- 在运行中的容器里手动迁移（预迁移、排查用）：`docker compose exec pdca npm run db:migrate:dist`。运行时镜像用 `npm ci --omit=dev --omit=optional` 安装且只复制 `dist`，没有 `tsx` 与源码，`npm run db:migrate` 在容器里不可用。
- 备份（先停服，保证 PGlite 文件一致）：
  ```bash
  umask 077
  backup="/var/backups/pdca/pglite-$(date +%F-%H%M%S)"
  mkdir -p "$backup"
  docker compose stop pdca
  docker compose cp pdca:/data/pglite "$backup/pglite"
  docker compose cp pdca:/data/pdca.config.json "$backup/pdca.config.json" || true
  docker compose start pdca
  chmod -R go= "$backup"
  find "$backup" -type f -print0 | sort -z | xargs -0 sha256sum > "$backup/SHA256SUMS"
  ```
  恢复时反向操作：停服后把备份中的 `pglite` 复制回容器 `/data/pglite`；如果备份包含 `pdca.config.json`，一并复制回 `/data/pdca.config.json`，再启动。通过向导完成的安装依赖该文件记住数据库选择，必须与数据成对备份；旧版本没有该文件时可忽略。
  备份恢复前先 `sha256sum -c` 校验清单。备份包含业务数据与数据库密码，必须加密后异地保存（如 `age -r <公钥>` 或 `gpg -c`），并按组织要求设置保留期；建议至少保留每日/每周各一份并从另一台机器实际恢复演练。仓库不保存任何备份。
  `npm run test:backup-restore` 会对真实 PostgreSQL（CI 使用 `postgres:17.12-alpine`）执行 `pg_dump` → 新建临时库 → `pg_restore` → 标记行与 `app.projects`/迁移记录计数比对，因此文档中的 dump/restore 路径有自动化回归支撑（需要可丢弃的测试库）。
- **外部 PostgreSQL**（团队、并发更高）：
  ```bash
  # 在 .env 中再设置 URL 安全的 POSTGRES_PASSWORD
  docker compose -f docker-compose.postgres.yml up -d --build
  umask 077
  backup="/var/backups/pdca/postgres-$(date +%F-%H%M%S).sql"
  docker compose -f docker-compose.postgres.yml exec -T db pg_dump -U pdca pdca > "$backup"
  chmod 600 "$backup"
  sha256sum "$backup" > "$backup.sha256"
  ```
  恢复前校验 `sha256sum -c`；备份同样应加密、异地保存并设定保留期。
  备份默认写到仓库外的 `/var/backups/pdca/`；不要改成仓库内 `backups/` 或根目录 `pdca-*.sql`，仓库已忽略这些文件名但最安全的做法仍是移出 Git 工作区。该文件会同时启动 `postgres:16.16-alpine` 和 PDCA；应用通过内部网络 `db:5432` 连接，数据保存在命名卷 `pdca-pgdata`。首次启动时应用自动建表与迁移。PGlite 与 PostgreSQL 之间没有内置全量迁移工具，切换前请先自行迁移数据。
- Dockerfile、Compose 文件和示例环境变量都在仓库根目录与 `deploy/` 中；镜像不包含反向代理，TLS 终止由 Caddy / nginx / Traefik 等提供。
- 推送 `v*` tag 后，GitHub Actions 会自动构建并推送镜像到 GHCR，见 [发布与 CI/CD](RELEASE.md)。

### 3.3 首次运行安装向导（Linux 自托管）

参考 Gitea 的网页安装方式：全新 Linux 生产实例第一次启动时，不直接假设数据库，而是在浏览器里让管理员选择「内置 PGlite」或「外部 PostgreSQL」。这比终端问答更适合 SSH 服务器和无交互终端的 Docker。

打开 `http://<服务器地址>:<端口>/` 会看到安装向导：

- **内置数据库 PGlite（默认）**：零配置；点击保存后创建 PGlite 数据目录并执行迁移。
- **外部 PostgreSQL**：填写 `postgresql://用户名:密码@主机:端口/数据库名`，可先点「测试连接」。连接和建表权限验证通过后执行迁移并保存选择。
- 保存配置并创建管理员后，安装接口永久关闭并切换到登录页。管理员由安装请求显式创建，不是首个注册用户。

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
- **绕过数据库选择**：在 `.env` 设置 `PDCA_SETUP=off` 可直接使用 PGlite；预填 `DATABASE_URL` 则直接连接 PostgreSQL。即使跳过数据库选择，全新实例若无管理员仍会进入“仅创建管理员”阶段并需要安装令牌，不能通过匿名注册提权。自动化部署应设置高熵 `PDCA_SETUP_TOKEN` 并调用带令牌的初始化流程。
- **默认 Compose**：新数据卷启动后显示向导。`docker-compose.postgres.yml` 已注入 `DATABASE_URL`，只跳过数据库选择，仍会要求安装令牌创建首个管理员。
- **不自动迁移已有数据**：向导只用于全新安装。已经使用 PGlite 的实例不会再次弹窗；切换数据库需要自行导出/迁移数据并调整配置，PGlite 与 PostgreSQL 之间没有内置全量迁移工具。
- **安全提示**：安装/测试/应用接口都要求 `X-Setup-Token`；没有令牌会返回 401。令牌来自启动日志或 `PDCA_SETUP_TOKEN`，默认每次启动重新生成。安装接口仍应只在可信网络暴露，默认 Compose 仅映射到 `127.0.0.1`，可配合 SSH 隧道。管理员创建完成后安装接口随即失效。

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
npm run db:migrate          # 源码部署：需要先在仓库根目录 npm ci
npm run db:migrate:dist     # 构建产物：等价于 node apps/server/dist/db/pg/migrate-cli.js
# Docker Compose：docker compose exec pdca npm run db:migrate:dist
```

- 只使用一个数据库账号，不需要额外的业务/认证角色，也不使用 RLS。
- 迁移使用 advisory lock，多个实例同时启动时只有一个实例执行迁移；已有迁移会按 `app.schema_migrations` 跳过。
- 如果运行账号只有 DML 权限，请由管理员账号预先执行迁移（`npm run db:migrate`；Docker 用 `docker compose exec pdca npm run db:migrate:dist`），否则应用启动时的自动迁移会失败。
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
| `BETTER_AUTH_SECRET` | 必需 | 高熵签名密钥，至少 32 字节；模板/低熵值启动失败。`npm run dev` 显式走仅开发密钥 |
| `BETTER_AUTH_URL` | 生产建议 | 对外访问地址，如 `https://pdca.example.com` |
| `EXTRA_TRUSTED_ORIGINS` | 否 | 逗号分隔的额外可信来源 |
| `HOST` / `PORT` | 否 | 监听地址/端口，默认 `127.0.0.1` / `3000` |
| `PDCA_WEB_DIR` | 否 | 前端构建产物目录；默认自动定位 `apps/web/dist` |
| `PDCA_SETUP` | 否 | `auto`（默认）/ `on` / `off`；Linux 生产实例首次启动的数据库安装向导开关 |
| `PDCA_SETUP_TOKEN` | 否 | 安装令牌；未设置时首次启动随机生成并打印到日志，设置后日志只提示来源 |
| `PDCA_ALLOW_REGISTRATION` | 否 | 默认 `true`；设为 `false` 后关闭公开自助注册，但被项目邀请的邮箱仍可通过邀请链接注册并加入（邀请一次性、7 天过期）。桌面版始终关闭公开注册 |
| `PDCA_TIMEZONE` / `TZ` | 否 | 业务 IANA 时区；`PDCA_TIMEZONE` 优先，默认 `Asia/Shanghai`。定期任务优先把创建者浏览器的 IANA 时区保存在系列中（客户端未提供时回退业务时区），并按该时区计算重复与 DST |
| `PDCA_DEFAULT_LOCALE` | 否 | 实例默认界面语言，仅支持 `en` 或 `zh-CN`，默认 `en`。语言、内容语言与业务时区相互独立；已登录用户的语言偏好优先 |
| `PDCA_TRUSTED_PROXIES` | 否 | 受信代理 CIDR（默认仅回环）。仅对来自这些对端的 `X-Forwarded-For` 做最右可信跳解析，防止客户端伪造限流 IP |
| `PDCA_METRICS_TOKEN` | 否 | `/metrics` 的 Bearer 令牌；未设置时仅允许规范化后的回环客户端抓取 |
| `LOG_LEVEL` | 否 | 结构化日志级别，默认 `info`，测试为 `silent` |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | 否 | 配置后启用 GitHub OAuth |
| `NODE_ENV` | 生产建议 | Docker 已设为 `production`；安全默认值不依赖它，缺少高熵密钥仍会失败 |
| `PDCA_PORT` | 否 | 仅 Docker Compose：映射到宿主机的端口，默认只绑定 `127.0.0.1:3000` |
| `POSTGRES_PASSWORD` / `POSTGRES_USER` / `POSTGRES_DB` | PostgreSQL Compose | 仅 `docker-compose.postgres.yml` 使用；`POSTGRES_PASSWORD` 必须是 URL 安全字符 |

上表是环境变量的权威来源：`npm run validate:config` 会交叉检查 `.env.example`、`deploy/docker.env.example`、两份 Compose 文件和 `apps/server/src` 中的运行变量；新增或删除变量时必须同步更新此表与模板。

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
- 生产必须使用 HTTPS，并把 `BETTER_AUTH_URL` 设为对外地址。如果暂时只能通过 `http://<内网IP>` 访问，把该来源原样加入 `EXTRA_TRUSTED_ORIGINS`（例如 `EXTRA_TRUSTED_ORIGINS=http://10.53.52.10`）：`BETTER_AUTH_URL` 对非回环地址要求 HTTPS，否则启动失败；而浏览器 Origin 必须命中可信来源列表，否则登录与写请求会被当成跨源拒绝。
- 从旧版本升级时同步收敛 nginx：0.3 起前端由应用进程托管，不要再保留 `root .../apps/web/dist` + `try_files $uri $uri/ /index.html` 的静态托管配置。容器部署里宿主机的 `apps/web/dist` 并不存在（前端在镜像内），访问 `/` 会因重写循环返回 500；整站 `location / { proxy_pass http://127.0.0.1:3000; ... }` 即可。
- 应用默认只监听 `127.0.0.1`；需要直接暴露时可设 `HOST=0.0.0.0`，但推荐放在反向代理后面。
- 如果应用在 Docker 私网中接收宿主机代理的连接，请把 `PDCA_TRUSTED_PROXIES` 设为实际代理 CIDR，并要求代理覆盖 `X-Forwarded-For`（nginx 的 `$proxy_add_x_forwarded_for` 或 Caddy 默认行为均追加真实远端地址，应用会从右向左跳过受信跳）。不要在应用可被直接访问时把公网地址加入受信代理。
- 健康检查：`GET /api/livez` 只验证进程存活；`GET /api/readyz` 验证数据库可查询并返回 200/503；`GET /api/health` 同时返回数据库信息，桌面启动还用它校验一次性 HMAC 证明。安装阶段 `/api/health` 返回 `{ status: "setup_required" }`。`GET /api/setup/status` 返回 `{ setupRequired, desktop, setupStage? }`。
- Prometheus 指标：`GET /metrics`（未设令牌时仅回环客户端可用），包含请求计数、延迟直方图、进程与运行时指标，以及 `pdca_recurring_tasks_created_total`。
- 代理层负责 HTTPS、访问限制、限流与请求日志；应用自身也记录结构化 JSON 请求日志和请求 ID。

## 7. 账号、邀请与安全

- 邮箱密码至少 10 个字符；可选 GitHub OAuth。
- 平台管理员只能由受保护的安装流程或桌面引导流程创建；之后开放注册的用户是普通账号。不要在初始化完成前把端口暴露给不可信网络。
- 项目邀请使用一次性令牌链接（7 天有效、只保存哈希、只能使用一次）；邮箱只是显示标签，不会按邮箱自动授权。
- 当前没有邮箱验证、找回密码或邮件发送服务。如果对公网开放注册，请通过代理层限制访问，或只启用 GitHub OAuth；不建议在无访问控制的情况下公开注册入口。
- 平台管理员可以查看全局用户/项目元数据、归档/恢复项目、发起所有权转移并查看审计日志。所有权转移需要管理员选择已存在的目标用户生成 24 小时一次性确认链接，目标账号本人接受后才生效；管理员不能只凭未验证邮箱直接转移。
- `BETTER_AUTH_SECRET` 必须使用随机值且不能提交到仓库；`.env` / `.env.local` 已被 gitignore。

## 8. 备份与升级

- **外部 PostgreSQL**：用 `pg_dump` / `pg_restore` 或托管服务快照备份；升级前先备份。
- **内置 PGlite**：停止应用后备份整个 `PDCA_DATA_DIR`；如果通过安装向导保存过 `pdca.config.json`（默认在其父目录），也要一并备份，恢复时一起放回。恢复时先停服再替换。
- Docker Compose 的备份命令见第 3.2 节；使用外部 PostgreSQL 时优先使用 `pg_dump`。
- 升级流程：备份 → 更新代码 → `npm ci` → `npm run build` → 重启；启动时自动执行新增迁移。Docker Compose 部署用 `git pull` + `docker compose up -d --build` 即可（构建阶段执行 `npm ci` 与构建）。
- 应用没有内置数据导入工具；从 PGlite 切到外部 PostgreSQL 前请先规划数据迁移。`/api/export` 现包含成员、重复系列和提醒，但仍不是跨数据库恢复工具。

## 9. 验证

```bash
npm run verify      # typecheck + 服务端覆盖率 + 前端测试 + build + 配置校验 + guard
npm run test:e2e    # Playwright；默认使用独立 PGlite 目录 data/e2e-pglite，无需外部数据库
```

E2E 默认使用本机 Chrome；CI 环境使用 Playwright Chromium。测试数据目录 `data/e2e-pglite` 与正式数据目录分离，每次 E2E 运行开始前会重置。CI 主矩阵另用真实 PostgreSQL 服务运行同一套数据库集成测试。

## 10. 已知限制与风险

- 应用是单进程单体；PGlite 数据目录不能被多个实例共享。
- 没有数据库 RLS 或独立数据库角色；项目隔离依赖应用层服务函数中的 `projectId` 条件。新增接口必须遵守 [架构说明](ARCHITECTURE.md) 与 [数据库说明](DATABASE.md) 的约束。
- 没有实时通知、邮件发送、找回密码、评论编辑/删除、任务删除接口。
- 仓库提供 Dockerfile 与 Compose 文件，但不包含带 TLS 的反向代理；请由部署环境提供 HTTPS 终止（Caddy / nginx / Traefik 等）与进程守护。
