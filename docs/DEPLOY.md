# PDCA v2 部署与数据库说明

> v2 没有旧数据兼容层。请使用全新数据库；旧版 `app.items` 数据表或没有迁移记录的旧本地演示库会被拒绝。

## 1. 默认：无需外部数据库

```bash
npm install
npm run build
npm start
```

- 不设置 `DATABASE_URL` 时，应用使用内置 **PGlite**（嵌入在 Node 进程里的 PostgreSQL），数据默认位于 `data/pglite`。
- 首次启动自动创建 schema、执行迁移；之后启动会跳过已应用的迁移。
- 只需要一个 Node 进程（Node 22+）；默认监听 `127.0.0.1:3000`。
- PGlite 只有一个连接，同一进程内的请求会排队执行，适合单机、小团队、演示或内部部署。**多实例共享数据、高并发写入或高可用场景请使用外部 PostgreSQL。**

## 2. 使用外部 PostgreSQL

1. 准备一个空的 PostgreSQL 数据库（版本建议 14+）。
2. 在 `.env.local` 或进程环境里设置单连接串：

```dotenv
DATABASE_URL=postgresql://pdca:密码@host:5432/pdca
```

3. 启动应用（会自动迁移），或先手动执行：

```bash
npm run db:migrate
```

说明：

- 应用只使用一个数据库账号，不再需要 `pdca_app` / `pdca_auth` 两个角色，也不使用 RLS。
- 自动迁移需要该账号有在目标库创建 schema/表的权限（通常使用库属主账号）。如果运行账号只有 DML 权限，请先用有权限的账号执行 `npm run db:migrate`。
- 迁移使用数据库 advisory lock，多个实例同时启动时只有一个实例执行迁移。
- 项目隔离由应用层的 `projectId` 查询保证，不依赖数据库角色或策略。

## 3. 环境变量

参考仓库根目录的 `.env.example`。本地可复制为 `.env`（共享默认）或 `.env.local`（本机覆盖，优先）；
进程环境变量（Docker Compose、systemd、托管平台注入）优先级最高。生产环境建议直接注入环境变量，不依赖文件。

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` | 可选。设置后使用外部 PostgreSQL；不设置则使用内置 PGlite |
| `PDCA_DATA_DIR` | 可选。内置数据库数据目录，默认 `data/pglite` |
| `BETTER_AUTH_SECRET` | 生产环境必须设置，至少 32 字节随机串 |
| `BETTER_AUTH_URL` | 对外访问地址，例如 `https://pdca.example.com` |
| `EXTRA_TRUSTED_ORIGINS` | 可选，逗号分隔的额外可信来源 |
| `HOST` / `PORT` | 可选，默认 `127.0.0.1` / `3000` |
| `TZ` | 业务时区，默认 `Asia/Shanghai` |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | 可选 GitHub OAuth |

GitHub OAuth 回调地址：`<BETTER_AUTH_URL>/api/auth/callback/github`。

## 4. 前端与反向代理

前端是 Vite 构建的静态站点（`apps/web/dist`），API 默认由 `apps/server` 在 3000 端口提供。生产推荐由同一个域名下的 nginx / Caddy 托管前端并反向代理 `/api`：

```nginx
server {
  listen 443 ssl;
  server_name pdca.example.com;

  root /srv/pdca/apps/web/dist;
  location / { try_files $uri $uri/ /index.html; }

  location /api/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

- 必须使用 HTTPS，并把 `BETTER_AUTH_URL` 设为公网地址。
- 前端与 API 需要同源（应用没有配置跨域 CORS，Cookie 也按同源使用）。
- 应用默认只监听 `127.0.0.1`；直接对外暴露时可以设置 `HOST=0.0.0.0`，但更推荐放在反向代理后面。
- 代理层应负责访问控制、HTTPS 和限流。

## 5. 备份与升级

- **外部 PostgreSQL**：使用 `pg_dump`（或托管服务快照）备份；升级前先备份并执行 `npm run build` / 重启完成迁移。
- **内置 PGlite**：停止应用后备份整个 `data/pglite` 目录即可（不要在运行中直接复制）。只有单实例可以访问该目录，不要放在网络文件系统上。
- 本版本没有旧版数据迁移脚本。切换到外部 PostgreSQL 时请从空库开始（如需搬运，请使用应用的导出接口或自建导入脚本）。

## 6. 账号与邀请

- Better Auth 本地邮箱密码（至少 10 个字符）+ 可选 GitHub OAuth。
- 首位注册用户自动成为平台管理员。
- 项目所有者添加成员时生成一次性邀请链接（7 天有效）。被邀请人登录/注册后打开 `/join?token=...` 接受；邮箱仅作为显示标签，不用于自动授权。
- 当前没有邮箱验证、找回密码和邮件发送服务。如果对公网开放注册，请先在代理层限制访问控制，或只启用 GitHub OAuth。

## 7. 验证

```bash
npm run verify        # typecheck + 纯领域测试覆盖率 + build + guard
npm run test:e2e      # Playwright，默认使用独立 PGlite 目录 data/e2e-pglite，无需外部数据库
```

E2E 默认使用本机 Chrome（CI 使用 Playwright Chromium）。如果本机没有 Chrome，请在 CI 环境运行或安装对应浏览器。

## 8. 运行限制

- 应用只支持单进程内共享一个连接池。**不要在多个实例之间共享 PGlite 数据目录**；需要水平扩展时使用外部 PostgreSQL。
- 内置 PGlite 模式没有真正的数据库角色隔离；请把数据目录权限限制给运行应用的系统用户。
- 业务隔离依赖应用层查询：新增接口必须调用带 `projectId` 的服务函数，并补充跨项目测试。
