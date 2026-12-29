<div align="center">
  <img src="desktop/assets/icon.png" alt="PDCA 工作台图标" width="96" />
  <h1>PDCA 工作台</h1>
  <p><strong>把每一个目标，拆成今天可以推进的一步。</strong></p>
  <p>自托管、跨语言的 PDCA 目标与任务管理工具，支持简体中文与 English。<br />从成功标准到任务执行，从周期检查到复盘改进，在一个地方完成闭环。</p>
  <p>
    <img src="https://img.shields.io/badge/version-0.3.1-6D5DF6?style=flat-square" alt="version 0.3.1" />
    <img src="https://img.shields.io/badge/Node.js-22%2B-3C873A?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 22+" />
    <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript strict" />
    <img src="https://img.shields.io/badge/Tauri-2-FFC131?style=flat-square&logo=tauri&logoColor=111111" alt="Tauri 2" />
    <img src="https://img.shields.io/badge/Database-PGlite%20%2F%20PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PGlite or PostgreSQL" />
    <img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Compose" />
  </p>
  <p>
    <a href="#功能一览">功能一览</a> ·
    <a href="#界面预览">界面预览</a> ·
    <a href="#快速开始">快速开始</a> ·
    <a href="#架构与技术栈">架构与技术栈</a> ·
    <a href="#文档导航">文档导航</a>
  </p>
</div>

<p align="center">
  <img src="docs/design/screenshots/calendar-today-live.png" alt="PDCA 工作台今日页：月历、当天安排与界面内提醒" width="100%" />
</p>

## 为什么是 PDCA 工作台

| 目标驱动，不是任务堆叠 | 计划、执行、检查、处理在一处 | 数据与部署自己掌握 |
|---|---|---|
| 每个目标都有成功标准、负责人、检查节奏和可选指标；任务只是实现目标的手段。 | 任务拆解、周期检查、复盘改进、评论与活动自然衔接，下一步可以直接变成新任务。 | 默认内置 PGlite，零配置即可使用；也可以连接外部 PostgreSQL，或用 Docker 自托管。 |

## 功能一览

| 阶段 | 能做什么 |
|---|---|
| **计划 Plan** | 私有/共享项目与成员角色；目标、成功标准、负责人、检查节奏、关键指标。 |
| **执行 Do** | 多级任务拆解、状态、负责人、截止时间；一屏月历与当天安排；RRULE 每天/每周/每月/每年定期任务。 |
| **检查 Check** | 记录实际结果、障碍、下一步与决策；周检查；目标进度与指标追踪。 |
| **处理 Act** | 完成并复盘、停止或重开目标；下一步直接生成任务；评论与系统 Activity 分离记录。 |
| **提醒与协作** | 任务和定期实例可设置多个提醒；全局提醒中心只负责通知与导引（打开任务、稍后 10 分钟、知道了），不直接完成任务；Windows 桌面版可发送系统通知；一次性邀请链接；平台管理；项目数据导出 JSON。 |
| **三种运行方式** | 本地开发、Docker/Linux 自托管、Windows 离线桌面版，复用同一套业务核心。 |

> 任务提醒显示在界面内（顶部铃铛打开提醒中心，今日页当天安排栏按选中日期展示）。提醒与通知只负责告知和导引，不修改任务状态；状态变更只在任务页与任务详情中进行。Windows 桌面版使用 Tauri 官方通知插件发送系统通知（应用运行时生效）。不依赖邮件服务器，也不发送短信或 Web 推送。功能边界与权限见 [功能边界、权限与设计目的](docs/features/feature-boundaries.md)。

界面语言可在登录页、安装向导以及工作台左下角的账户菜单中切换为简体中文或 English。界面语言、用户书写的内容和业务时区相互独立；已登录用户的语言偏好保存在账号上。任务日历的年视图、周起始日、日期与数字格式随当前 locale 变化。

## 界面预览

| 目标管理 | 周期检查 |
|:---:|:---:|
| ![目标页](docs/design/screenshots/objectives-live.png) | ![周检查](docs/design/screenshots/weekly-live.png) |

| 任务执行 | 平台管理 |
|:---:|:---:|
| ![任务页](docs/design/screenshots/tasks-live.png) | ![平台管理](docs/design/screenshots/admin-live.png) |

更多截图与视觉说明见 [docs/README.md](docs/README.md#设计资料)。

## 快速开始

### 本地开发

需要 Node.js 22.12+（推荐使用 [.node-version](.node-version) 固定的 22.24.0）和 npm。

```bash
npm ci
npm run dev
```

打开 <http://127.0.0.1:5173>。首次运行会进入受保护的安装向导：从服务端启动日志复制“本次安装令牌”，设置平台管理员邮箱和密码。管理员创建完成后会获得一个私有项目「我的项目」；后续用户通过正常注册和邀请加入。

- 默认数据保存在 `data/pglite`，首次启动自动建表并迁移。
- 不需要预先安装 PostgreSQL，也不需要 `.env`。
- 需要自定义配置时，复制 [.env.example](.env.example) 为 `.env` 或 `.env.local`。
- 首次打开后可在登录页右上角切换界面语言；已登录用户可在左下角账户菜单中切换。实例默认语言由 `PDCA_DEFAULT_LOCALE` 设置（`en` 或 `zh-CN`，默认 `en`）。
- 安装令牌只用于首次初始化；初始化完成后安装向导与 `/api/setup/*` 写接口都会关闭。也可在启动前设置高熵的 `PDCA_SETUP_TOKEN`，此时日志不会打印令牌本身。

### Docker Compose 自托管（Linux）

```bash
cp deploy/docker.env.example .env   # 至少替换 BETTER_AUTH_SECRET，并核对 BETTER_AUTH_URL
docker compose up -d --build
docker compose logs -f pdca         # 全新实例首次启动时读取本次安装令牌
```

打开 <http://localhost:3000>，在安装向导中输入日志里的安装令牌，选择内置 PGlite 或外部 PostgreSQL，并创建平台管理员。数据保存在命名卷 `pdca-data`。不要把未完成初始化或直接暴露到公网的实例交给不可信访问者。

外部 PostgreSQL 的编排、反向代理、HTTPS、systemd、备份与升级见 [部署说明](docs/DEPLOY.md)。

官方发布平台与架构：Windows 10/11 x64 桌面安装包；Linux amd64/arm64 以 GHCR 多架构容器镜像交付（不提供 Linux 原生二进制或离线 tar，也没有 macOS 桌面包）。详见 [发布与 CI/CD](docs/RELEASE.md#平台支持矩阵)。

### Windows 离线桌面版

面向 Windows 10/11 x64，安装后自动使用本机账号并进入工作台，不需要联网访问业务服务。安装包配置为通过 Tauri 引导器安装/修复 **WebView2**，因此首次安装此组件时可能需要联网；已安装 WebView2 的机器不需要。

最终用户可从 [GitHub Releases](https://github.com/justinzhou0928/pdca/releases/latest) 下载发布工作流生成的附件：

- `PDCA-<版本>-setup.exe`：按当前用户安装，无需管理员权限。
- `PDCA-<版本>-portable.zip`：解压后直接运行 `PDCA.exe`。

桌面版安装包约 30–34 MiB、便携包约 49–54 MiB（体积取决于打包机的 Node 版本），业务服务端仍然是 TypeScript；Rust 只用于编译 Tauri 外壳，终端用户不需要安装 Rust 或 Node。数据默认位于 `%APPDATA%\PDCA`，与服务器版不自动同步。桌面版与 Web 共用同一套页面和顶栏（搜索 + 提醒铃铛）；桌面专属的「本地数据与备份…」和「退出应用」位于左下角账户菜单，不另设原生菜单栏。

开发者构建（需要 [rust-toolchain.toml](rust-toolchain.toml) 固定的 Rust 1.101.0、MSVC 生成工具与 Windows SDK）：

```powershell
npm install
npm run build
cd desktop
npm install
npm run dist:win
```

完整说明、数据与备份、WebView2 前提、验证范围见 [离线桌面版文档](docs/DESKTOP.md)，发布流程见 [发布与 CI/CD](docs/RELEASE.md)。

## 架构与技术栈

```mermaid
flowchart LR
    subgraph Clients["客户端"]
        Web["浏览器 SPA"]
        Desktop["Windows 桌面版<br/>Tauri 2 + WebView2"]
    end
    Web -->|"HTTPS · /api"| API["Hono API<br/>TypeScript 模块化单体"]
    Desktop -->|"内置 Node · 127.0.0.1"| API
    API -->|Drizzle ORM| DB{"数据层"}
    DB -->|"默认 · 进程内"| PGlite["PGlite"]
    DB -->|"DATABASE_URL"| PostgreSQL["外部 PostgreSQL"]
```

- **同一套核心**：开发、Docker 与桌面版复用同一套服务端、前端和数据库 schema；桌面版只是多了一个 Tauri 外壳与随包 Node 运行时。
- **模块化单体**：`identity / access / objectives / work / calendar / timeline / insights / platform`，项目隔离与权限在应用层统一执行。
- **单连接池**：默认内嵌 PGlite（零配置），设置 `DATABASE_URL` 后切换外部 PostgreSQL，两种模式共用同一份 SQL 与迁移。

| 层 | 技术 |
|---|---|
| 服务端 | Node.js 22+、TypeScript strict、Hono、Drizzle ORM、Zod |
| 数据库 | PGlite（默认）或 PostgreSQL |
| 身份与权限 | Better Auth 邮箱密码 + 可选 GitHub OAuth；项目级 owner/editor/viewer |
| 前端 | React 18、Vite、React Router、TanStack Query、FullCalendar |
| 桌面端 | Tauri 2（Rust 外壳）、系统 WebView2、随包 Node 运行时 |
| 测试与质量 | Vitest、Playwright、jscpd（重复率）、文件行数与迁移编号护栏 |

更详细的产品边界、领域模型、权限、API 契约与前端结构见 [架构说明](docs/ARCHITECTURE.md)。

## 验证

```bash
npm run verify        # 类型检查 + 服务端覆盖率 + 前端测试 + 构建 + 配置校验 + guard
npm run test:e2e      # Playwright 浏览器流程，默认使用本机 Chrome
```

桌面运行时可以单独做无窗口冒烟验证：

```bash
cd desktop
npm run smoke:runtime
```

更多质量门槛、文件行数、重复率与开发约定见 [AGENT.md](AGENT.md)。CI 使用 Playwright 自带 Chromium；日常本地 E2E 默认使用已安装的 Chrome。

## 环境变量速查

加载优先级：`进程环境变量 > .env.local > .env`。写 Docker Compose 或 systemd 配置时，通常只需要关注：

| 变量 | 用途 |
|---|---|
| `DATABASE_URL` | 外部 PostgreSQL 连接串；不设置时由 `pdca.config.json`（可能由安装向导写入）、已有 PGlite 数据或默认 PGlite 决定 |
| `BETTER_AUTH_SECRET` | 必须设置高熵随机值（例如 `openssl rand -hex 32`）；模板/低熵值会启动失败。本地 `npm run dev` 显式使用 `PDCA_INSECURE_DEV=1` |
| `BETTER_AUTH_URL` | 对外访问地址，例如 `https://pdca.example.com` |
| `HOST` / `PORT` | 监听地址与端口，默认 `127.0.0.1:3000` |
| `PDCA_DATA_DIR` | 内置数据库数据目录，默认 `data/pglite` |
| `PDCA_SETUP_TOKEN` | 可选的一次性安装令牌；未设置时首次启动生成并打印到日志 |
| `PDCA_TIMEZONE` / `TZ` | 业务时区，默认 `Asia/Shanghai`；定期任务优先保存创建者浏览器的 IANA 时区（缺省回退业务时区）并按该时区计算重复与 DST |
| `PDCA_METRICS_TOKEN` | 可选远端抓取 `/metrics` 的 Bearer 令牌；未设置时仅允许规范化后的回环客户端访问 |
| `PDCA_TRUSTED_PROXIES` | 受信代理 CIDR，默认 `127.0.0.1/32,::1/128`；Compose 默认放宽到 Docker 私网段，请按部署收窄 |
| `PDCA_DEFAULT_LOCALE` | 实例默认界面语言，`en` 或 `zh-CN`，默认 `en`；浏览器或账号已有语言偏好时优先 |

完整变量、首次安装向导（`PDCA_SETUP`）、GitHub OAuth、监控与反向代理配置见 [部署说明](docs/DEPLOY.md) 和 [.env.example](.env.example)。本轮审计和整改证据见 [整改登记表](docs/audit/REMEDIATION-REGISTER.md)。

## 文档导航

| 文档 | 你会在这里找到 |
|---|---|
| [架构说明](docs/ARCHITECTURE.md) | 产品边界、领域模型、模块划分、项目隔离、API 与前端结构 |
| [数据库说明](docs/DATABASE.md) | PGlite / PostgreSQL 共用 schema、迁移、备份与恢复 |
| [部署说明](docs/DEPLOY.md) | 本地启动、Docker、首次安装向导、环境变量、HTTPS、systemd |
| [离线桌面版](docs/DESKTOP.md) | Tauri 2 外壳、自动登录、安装包与便携包、数据目录、已知限制 |
| [发布与 CI/CD](docs/RELEASE.md) | main/PR 门禁、SBOM、来源证明、发布和回滚 |
| [文档索引](docs/README.md) | 全部功能文档与设计资料入口 |
| [开发约定](AGENT.md) | 代码边界、数据库约定、测试与质量门槛 |
| [贡献指南](CONTRIBUTING.md) / [安全策略](SECURITY.md) | 开发流程、必跑检查与私密漏洞报告渠道 |
| [变更日志](CHANGELOG.md) | 版本变更、已知限制与许可证说明 |

<details>
<summary>项目结构</summary>

```text
apps/server/src/
  modules/       identity / access / objectives / work / calendar / timeline / insights / platform
  infra/         数据库连接与事务、HTTP、错误、环境、静态资源与首次安装应用
  db/            Drizzle schema 汇总、迁移执行器与 SQL 迁移
apps/web/src/    React 前端（features / components / lib / api）
packages/shared/ 跨端类型、权限矩阵、指标与时间工具
desktop/         Windows 桌面版：Tauri 2 外壳、运行时整理与打包脚本
e2e/             Playwright 浏览器流程
docs/            架构、部署、数据库、桌面版与设计资料
deploy/          Docker 环境变量与 Caddy 示例
.github/         GitHub Actions 发布工作流
Dockerfile       单进程 Web 镜像
docker-compose*.yml  Linux 自托管编排
```

</details>

## 常见问题

**必须安装 PostgreSQL 吗？**
不需要。默认使用进程内的 PGlite，适合单人、小团队和单机部署；需要更高并发、多实例或高可用时设置 `DATABASE_URL` 改用外部 PostgreSQL。

**Windows 桌面版需要 Node 或 Rust 吗？**
终端用户都不需要：Node 运行时已经随包携带，Rust 只用于构建 Tauri 外壳。系统需要 WebView2。

**可以从旧版 v1 升级吗？**
不可以。v2 没有 v1 数据、接口或页面兼容层；旧 `app.items` 等表会被识别并拒绝。请使用全新的数据库。

**桌面版会自动同步服务器数据吗？**
不会。桌面版是单机单用户工作区，数据只在本机；跨设备可使用项目 JSON 导出，或按桌面文档备份和恢复整个数据目录。多人协作请使用 Docker/Linux 服务器版。

**提醒会发邮件或系统通知吗？**
任务提醒显示在应用内：顶部铃铛打开全局提醒中心，今日页当天安排栏按选中日期展示。提醒中心只提供“打开任务”的导引以及“稍后 10 分钟”“知道了”等提醒状态操作，不能直接完成任务；完成任务请进入任务页或任务详情。Windows 桌面版还会请求系统通知权限并发送本地通知（应用运行时生效）。不依赖邮件服务器，不发送 Web 推送。

## 当前边界

- 账号体系支持邮箱密码与可选 GitHub OAuth；暂无邮箱验证、找回密码、评论删除/任务删除接口。
- 不支持数据库 RLS 或多套数据库角色，项目隔离由应用层负责。
- 桌面版暂无自动更新与云同步；关闭主窗口会隐藏到系统托盘继续运行，左键托盘图标恢复窗口，账户菜单「退出应用」或托盘右键菜单「退出」才真正退出；不会开机自启。Windows 11 默认把新托盘图标放进右下角 `^` 溢出区，可拖到任务栏固定显示。系统通知由应用运行时轮询发送，不保证退出应用后的离线定时通知。安装版为当前用户安装，不要求管理员；便携版解压即用，启动时在当前用户注册通知身份（HKCU），同样不要求管理员。
- 详细边界与后续扩展约定见 [架构说明](docs/ARCHITECTURE.md) 和 [文档索引](docs/README.md)。
