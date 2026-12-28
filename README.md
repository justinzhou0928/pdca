<div align="center">
  <img src="desktop/assets/icon.png" alt="PDCA 工作台图标" width="96" />
  <h1>PDCA 工作台</h1>
  <p><strong>把每一个目标，拆成今天可以推进的一步。</strong></p>
  <p>自托管、中文优先的 PDCA 目标与任务管理工具。<br />从成功标准到任务执行，从周期检查到复盘改进，在一个地方完成闭环。</p>
  <p>
    <img src="https://img.shields.io/badge/version-v2-6D5DF6?style=flat-square" alt="version v2" />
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
| **提醒与协作** | 任务和定期实例可设置多个界面内提醒；一次性邀请链接；平台管理；项目数据导出 JSON。 |
| **三种运行方式** | 本地开发、Docker/Linux 自托管、Windows 离线桌面版，复用同一套业务核心。 |

> 提醒目前只在界面内显示（顶部铃铛与今日页当天安排栏），不发送邮件、短信或系统推送。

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

需要 **Node.js 22+** 和 npm。

```bash
npm install
npm run dev
```

打开 <http://127.0.0.1:5173>，点击「创建账号」注册；首位注册用户自动成为平台管理员，并获得一个私有项目「我的项目」。

- 默认数据保存在 `data/pglite`，首次启动自动建表并迁移。
- 不需要预先安装 PostgreSQL，也不需要 `.env`。
- 需要自定义配置时，复制 [.env.example](.env.example) 为 `.env` 或 `.env.local`。

### Docker Compose 自托管（Linux）

```bash
cp deploy/docker.env.example .env   # 至少设置 BETTER_AUTH_SECRET 和 BETTER_AUTH_URL
docker compose up -d --build
```

打开 <http://localhost:3000>，在首次运行向导中选择内置 PGlite 或外部 PostgreSQL，然后创建第一个账号。数据保存在命名卷 `pdca-data`。

外部 PostgreSQL 的编排、反向代理、HTTPS、systemd、备份与升级见 [部署说明](docs/DEPLOY.md)。

### Windows 离线桌面版

面向 Windows 10/11 x64，安装后自动使用本机账号并进入工作台，不需要联网访问业务服务。运行时依赖系统 **WebView2**（Windows 11 和多数已更新的 Windows 10 已自带）。

最终用户可从 [GitHub Releases](https://github.com/justinzhou0928/pdca/releases/latest) 下载发布工作流生成的附件：

- `PDCA-<版本>-setup.exe`：按当前用户安装，无需管理员权限。
- `PDCA-<版本>-portable.zip`：解压后直接运行 `PDCA.exe`。

桌面版安装包约 30–34 MiB、便携包约 49–54 MiB（体积取决于打包机的 Node 版本），业务服务端仍然是 TypeScript；Rust 只用于编译 Tauri 外壳，终端用户不需要安装 Rust 或 Node。数据默认位于 `%APPDATA%\PDCA`，与服务器版不自动同步。

开发者构建（需要 Rust stable 1.97+、MSVC 生成工具与 Windows SDK）：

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
npm run verify        # 类型检查 + 单测覆盖率 + 构建 + guard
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
| `BETTER_AUTH_SECRET` | 生产环境必须设置，至少 32 字节随机串 |
| `BETTER_AUTH_URL` | 对外访问地址，例如 `https://pdca.example.com` |
| `HOST` / `PORT` | 监听地址与端口，默认 `127.0.0.1:3000` |
| `PDCA_DATA_DIR` | 内置数据库数据目录，默认 `data/pglite` |

完整变量、首次安装向导（`PDCA_SETUP`）、GitHub OAuth 与反向代理配置见 [部署说明](docs/DEPLOY.md) 和 [.env.example](.env.example)。

## 文档导航

| 文档 | 你会在这里找到 |
|---|---|
| [架构说明](docs/ARCHITECTURE.md) | 产品边界、领域模型、模块划分、项目隔离、API 与前端结构 |
| [数据库说明](docs/DATABASE.md) | PGlite / PostgreSQL 共用 schema、迁移、备份与恢复 |
| [部署说明](docs/DEPLOY.md) | 本地启动、Docker、首次安装向导、环境变量、HTTPS、systemd |
| [离线桌面版](docs/DESKTOP.md) | Tauri 2 外壳、自动登录、安装包与便携包、数据目录、已知限制 |
| [发布与 CI/CD](docs/RELEASE.md) | tag 自动发布、Windows 产物、GHCR 镜像与校验 |
| [文档索引](docs/README.md) | 全部功能文档与设计资料入口 |
| [开发约定](AGENT.md) | 代码边界、数据库约定、测试与质量门槛 |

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
目前不会。提醒只显示在应用内的顶部铃铛与今日页当天安排栏。

## 当前边界

- 账号体系支持邮箱密码与可选 GitHub OAuth；暂无邮箱验证、找回密码、评论删除/任务删除接口。
- 不支持数据库 RLS 或多套数据库角色，项目隔离由应用层负责。
- 桌面版暂无自动更新、系统托盘、系统通知与云同步。
- 详细边界与后续扩展约定见 [架构说明](docs/ARCHITECTURE.md) 和 [文档索引](docs/README.md)。
