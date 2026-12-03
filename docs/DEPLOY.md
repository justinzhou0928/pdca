# 部署手册（Linux 单机 + systemd + nginx）

目标形态：

    浏览器 → nginx :80/:443 → Node 127.0.0.1:3000 → PostgreSQL

- 前端静态文件由 nginx 直接返回。
- `/api` 反向代理给 Node。
- Node 由 systemd 托管，开机自启。
- 后端只监听 `127.0.0.1`，因此 nginx 必须与 Node 在同一台机器。

文中占位符：`<DOMAIN>` 站点域名，`<SERVER_IP>` 服务器地址，`<REPO>` 仓库地址，`<USER>` 运行用户。

## 1. 前置条件

- Ubuntu 22.04 / 24.04（其他发行版命令自行对应）
- Node.js 22+
- nginx
- 能访问 PostgreSQL（远程或本机）
- 域名（仅 HTTPS 需要）

安装 Node 22：

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs nginx
node -v   # 应为 v22.x
```

## 2. 创建运行用户与目录

```bash
sudo adduser --system --group --home /opt/pdca pdca
sudo mkdir -p /opt/pdca
sudo chown -R pdca:pdca /opt/pdca
```

## 3. 获取代码并构建

```bash
sudo -u pdca -H bash -lc 'git clone <REPO> /opt/pdca'
sudo -u pdca -H bash -lc 'cd /opt/pdca && npm ci'
sudo -u pdca -H bash -lc 'cd /opt/pdca && npm run build'
```

构建产物：

- `apps/web/dist/`：前端静态文件
- `apps/server/dist/index.js`：后端入口

## 4. 配置 `.env.local`

```bash
sudo -u pdca -H nano /opt/pdca/.env.local
sudo chmod 600 /opt/pdca/.env.local
```

远程数据库版本：

```dotenv
DATABASE_URL=postgresql://pdca:<密码>@10.53.52.10:5432/pdca?options=-c%20timezone%3DAsia%2FShanghai
APP_DATABASE_URL=postgresql://pdca_app:<密码>@10.53.52.10:5432/pdca?options=-c%20timezone%3DAsia%2FShanghai
AUTH_DATABASE_URL=postgresql://pdca_auth:<密码>@10.53.52.10:5432/pdca?options=-c%20timezone%3DAsia%2FShanghai

BETTER_AUTH_SECRET=<至少 32 位随机串>
BETTER_AUTH_URL=https://<DOMAIN>

BOOTSTRAP_ADMIN_EMAIL=admin@pdca.local
BOOTSTRAP_ADMIN_PASSWORD=<首次建号密码>

# Casdoor 统一身份（OIDC）
CASDOOR_URL=https://casdoor.example.com
CASDOOR_CLIENT_ID=<Casdoor 应用 client id>
CASDOOR_CLIENT_SECRET=<Casdoor 应用 client secret>
AUTH_LOCAL_LOGIN=0
```

说明：

- `DATABASE_URL` 是 owner，只给迁移用；运行时只用下面两个。
- `APP_DATABASE_URL` 必须是 `pdca_app`，用 owner 会让 RLS 失效。
- `AUTH_DATABASE_URL` 必须是 `pdca_auth`，它需要 BYPASSRLS。
- 密码含 `#` 或空格时，`EnvironmentFile` 解析会出问题，改用不含这些字符的密码。
- 测试库连接串只在跑测试时需要，生产机可以不配。
- 数据库不在本机时，连接串追加 `&sslmode=verify-full` 并配置 CA（`PGSSLROOTCERT`）；默认 `prefer` 可能明文传输，也验证不了证书。

## 5. 数据库准备

### 5.1 使用已有远程库

确认目标库已存在，且三个角色可用。然后在应用机上执行迁移（见第 6 节）。若角色还没建，在数据库主机上执行 5.2 的建角色语句。

### 5.2 数据库在本机

安装 PostgreSQL 18（使用 PGDG 源）：

```bash
sudo apt install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh
sudo apt install -y postgresql-18
```

然后建角色与库：

```bash
sudo -u postgres psql <<'SQL'
create role pdca login superuser password '<owner密码>';
create role pdca_app login nosuperuser nobypassrls password '<app密码>';
create role pdca_auth login nosuperuser bypassrls password '<auth密码>';
create database pdca owner pdca;
create database pdca_test owner pdca;
SQL
```

把 `.env.local` 里的主机改为 `127.0.0.1`。防火墙不要放行 5432。

## 6. 迁移与首个管理员

```bash
cd /opt/pdca
sudo -u pdca -H bash -lc 'cd /opt/pdca && npm run db:migrate'
sudo -u pdca -H bash -lc 'cd /opt/pdca && npm run db:bootstrap-admin -w @pdca/server'
```

- 第一条创建 `app` / `tenancy` / `auth` 三个 schema、全部表与 RLS 策略，并给应用角色授权。
- 第二条创建首个管理员与个人空间；密码取自 `.env.local`。

## 7. 登录来源配置

Casdoor 侧新建应用，回调地址填 `https://<DOMAIN>/api/auth/callback/casdoor`，授权范围选 `openid profile email`。然后在 `.env.local` 配置：

```dotenv
CASDOOR_URL=https://casdoor.example.com
CASDOOR_CLIENT_ID=<client id>
CASDOOR_CLIENT_SECRET=<client secret>
AUTH_LOCAL_LOGIN=0
```

迁移期可先保留 `AUTH_LOCAL_LOGIN=1`，用一个本地管理员验证业务；确认 Casdoor 登录、用户按邮箱合并、个人空间解析都正常后，再改成 `0` 并重启。Casdoor 账号首次登录会按邮箱匹配本地用户；新用户自动创建个人空间。

角色映射：在 Casdoor 建 `pdca_admin` 角色并分配给管理员；应用的 Token 配置使用 `JWT-Custom`，在 Token attributes 增加 `roles → Existing Field → Roles → Array`。后端默认把命中 `pdca_admin` 的账号映射为 `admin`，其余为 `user`；一个用户同时有普通和管理员角色时取管理员。角色名不同可用 `CASDOOR_ADMIN_ROLE` 覆盖。

Better Auth 会自动信任 `BETTER_AUTH_URL` 的 origin，同时代码已内置信任本地开发地址（`127.0.0.1` 与 `localhost` 的 5173 / 3000 端口）。因此只要第 4 节的 `BETTER_AUTH_URL` 与浏览器地址完全一致（协议 + 主机 + 端口，结尾不加 `/`），登录就能通过，无需改代码。

站点有多个访问地址（例如 IP 与域名并用）时，不必改代码，在 `.env.local` 追加 `EXTRA_TRUSTED_ORIGINS`（逗号分隔）即可：

```dotenv
EXTRA_TRUSTED_ORIGINS=http://<SERVER_IP>,https://<DOMAIN>
```

然后重启：

```bash
sudo systemctl restart pdca
```

## 8. systemd 托管

创建 `/etc/systemd/system/pdca.service`：

```ini
[Unit]
Description=PDCA personal task board
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=pdca
Group=pdca
WorkingDirectory=/opt/pdca
EnvironmentFile=/opt/pdca/.env.local
Environment=NODE_ENV=production
Environment=TZ=Asia/Shanghai
ExecStart=/usr/bin/node /opt/pdca/apps/server/dist/index.js
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true

[Install]
WantedBy=multi-user.target
```

启动：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now pdca
sudo systemctl status pdca
curl http://127.0.0.1:3000/api/health
```

看到 `{"status":"ok"}` 再继续。若失败：

```bash
sudo journalctl -u pdca -n 100 --no-pager
```

## 9. nginx 反向代理

创建 `/etc/nginx/conf.d/pdca.conf`：

```nginx
server {
    listen 80;
    server_name <DOMAIN> <SERVER_IP>;

    server_tokens off;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;

    root /opt/pdca/apps/web/dist;
    index index.html;
    charset utf-8;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }

    location = /index.html {
        add_header Cache-Control "no-store";
    }

    location ~* \.(js|css|png|svg|woff2)$ {
        expires 7d;
        add_header Cache-Control "public";
    }
}
```

检查并重载：

```bash
sudo nginx -t
sudo systemctl reload nginx
sudo chmod o+x /opt/pdca /opt/pdca/apps /opt/pdca/apps/web
sudo chmod -R o+rX /opt/pdca/apps/web/dist
```

## 10. HTTPS

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d <DOMAIN>
```

证书自动续期由 certbot 的 timer 负责。完成后：

1. `.env.local` 的 `BETTER_AUTH_URL` 改为 `https://<DOMAIN>`。
2. `sudo systemctl restart pdca`。
3. 确认 `X-Forwarded-Proto` 已透传，否则 Cookie 可能不带 `secure`。
4. 若 certbot 未自动加 HSTS，在 HTTPS server 块补：

```nginx
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

## 11. 验收清单

1. `curl https://<DOMAIN>/api/health` 返回 200。
2. 浏览器打开站点，出现登录页。
3. 用 Casdoor 账号登录成功，刷新后仍保持登录。
4. 创建一条事项，出现在今日总览或全部事项页。
5. 开始执行、写一条执行记录。
6. 提交未达成检查，必须填偏差或原因与去向，缺项被拒。
7. 提交达成检查，必须填实际结果，成功后事项变已完成。
8. 用另一个账号登录，看不到第一个账号的事项。
9. 重启机器后，`systemctl status pdca` 仍为 running。

## 12. 日常升级

```bash
cd /opt/pdca
# 升级前确认外部 Flink / DataX 备份或快照已完成

sudo systemctl stop pdca
sudo -u pdca -H bash -lc 'cd /opt/pdca && git pull'
sudo -u pdca -H bash -lc 'cd /opt/pdca && npm ci'
sudo -u pdca -H bash -lc 'cd /opt/pdca && npm run build'
sudo -u pdca -H bash -lc 'cd /opt/pdca && npm run db:migrate'
sudo systemctl start pdca
curl http://127.0.0.1:3000/api/health
```

回滚：

```bash
cd /opt/pdca
sudo -u pdca -H bash -lc 'cd /opt/pdca && git checkout <上一个版本> && npm ci && npm run build'
sudo systemctl restart pdca
# 数据库结构变更需用外部备份快照恢复
```

## 13. 故障排查

1. 502 Bad Gateway：`systemctl status pdca`，再看 `journalctl -u pdca -n 100`。
2. 登录报 origin / 403：实际访问地址未被信任。确认 `BETTER_AUTH_URL` 与浏览器地址一致，或在 `.env.local` 用 `EXTRA_TRUSTED_ORIGINS` 补充该地址（见第 7 节）。
3. 登录 500：`AUTH_DATABASE_URL` 缺失，或 `pdca_auth` 没有 BYPASSRLS。
4. 有数据但页面为空：`APP_DATABASE_URL` 误用了 owner 或认证角色，检查用户名。
5. 端口被占用：`ss -ltnp | grep 3000`，结束旧进程后 `systemctl restart pdca`。
6. 时间显示不对：连接串缺少 `options=-c timezone=Asia/Shanghai`。
7. 日志报 `Rate limiting could not determine a client IP`：代码已信任回环代理并从 `X-Forwarded-For` 解析真实 IP（`advanced.ipAddress`），先确认 nginx 转发了 `X-Forwarded-For` / `X-Real-IP`（见第 9 节）；前面还有公司网关时，限流按最近一层不可信出口 IP 计桶，属预期。

## 14. 监控与心跳（Uptime Kuma）

优先用 Kuma 的 HTTP(s) 监控主动抓取，而不是让服务推送：

1. 监控类型选 `HTTP(s)`，地址填 `https://<DOMAIN>/api/health`。
2. 间隔 60s、超时 10s、重试 1 次；接受状态码 200。
3. 可加关键字 `"status":"ok"`，防止反代返回 200 的维护页被误判为正常。

理由：`/api/health` 每次都执行 `select current_database()`，能同时覆盖进程退出、端口不通、数据库不可用；配置全在 Kuma 侧，调整频率不用发版。

只有 Kuma 抓不到该地址（服务只能出网、跨网段、无对外入口）时才用 Push：

1. Kuma 新建 `Push` 监控，间隔 60s、宽限 60s，复制推送地址。
2. 在 `.env.local` 增加：

```bash
KUMA_PUSH_URL=https://kuma.example.com/api/push/xxxxxxxx
KUMA_PUSH_INTERVAL_MS=30000
```

3. `sudo systemctl restart pdca`，日志出现「已启用 Kuma 推送心跳」即生效。

推送前会先对数据库做一次探活；数据库不可用时不推送，让 Kuma 按超时判定 DOWN，避免上报虚假的 UP。推送间隔应小于 Kuma 的监控间隔（默认 30s 对 60s）。

## 15. 已知限制

- 后端监听地址硬编码为 `127.0.0.1`，反向代理必须同机。
- 单进程运行，不支持多实例水平扩展；个人使用足够。
- 后端不提供静态文件服务，必须由 nginx 托管 `apps/web/dist`。
- `BETTER_AUTH_URL` 必须与访问地址一致；多地址场景才需要扩展 `trustedOrigins`，见第 7 节。
- 数据库备份与同步由外部 Flink / DataX 负责，应用本身不提供备份任务。
