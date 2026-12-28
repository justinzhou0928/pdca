# 离线桌面版（Windows）

> 适用版本：v2。桌面版面向 Windows 10/11 x64，界面、服务端与数据库全部在本机运行，不需要网络访问业务服务。

## 1. 定位

- **同一套核心**：Tauri 2 只负责窗口、原生菜单、单实例与生命周期；业务 API、前端、数据库仍是仓库里的 `apps/server`、`apps/web`、`packages/shared` 与内置 PGlite，不维护第二套后端。
- **Rust 只存在于桌面外壳与构建阶段**：`desktop/src-tauri` 编译为 `PDCA.exe`，不再像 Electron 那样携带 Chromium。业务代码全部仍是 TypeScript；终端用户不需要安装 Rust 或 Node。
- **离线单用户工作区**：首次启动自动创建本机账号并直接进入工作台，不显示注册/登录流程；数据目录与旧 Electron 桌面版保持一致。
- **两种分发形态**：
  - `PDCA-<版本>-setup.exe`：NSIS 按当前用户安装的安装包，不需要管理员权限。
  - `PDCA-<版本>-portable.zip`：解压后直接运行 `PDCA.exe`，不安装、不写注册表。
- **前置条件：系统 WebView2 Runtime**：Windows 11 与多数已更新的 Windows 10 已自带。安装包与便携包均**不包含** WebView2 离线安装器或固定版本运行时；如果目标机器没有 WebView2，需要提前安装 Microsoft Edge WebView2 Evergreen Runtime，否则窗口无法创建。
- **首发范围**：Windows x64。macOS/Linux 桌面包、自动更新、代码签名、系统级通知与云端同步不在范围内。

## 2. 运行结构

```text
PDCA.exe（Tauri 2 外壳，Rust 编译，约 4.5 MiB）
   │  1. 使用 %APPDATA%\PDCA 下的 desktop-config.json 和 PGlite 数据目录
   │  2. 为本机回环地址选择空闲端口，生成随机启动令牌
   ▼
runtime/node.exe → runtime/apps/server/dist/index.js（现有 Hono + PGlite 服务）
   ├─ 托管 runtime/apps/web/dist 静态前端
   └─ 数据写入 %APPDATA%\PDCA\pglite
   │  3. Tauri 等待 /api/health 通过
   ▼
WebView2 窗口 → http://127.0.0.1:<临时端口>/api/desktop/session?token=…
   └─ 服务端校验启动令牌、登录/创建本机账号并写入会话 Cookie，302 到 /today
```

- 服务只监听 `127.0.0.1`，不对局域网开放；每次启动使用新的临时端口。
- 自动登录入口只对设置了桌面环境变量与启动令牌的进程开放，普通服务器部署不会注册这个路由。
- 桌面运行模式由服务端通过 `/api/setup/status` 显式返回；界面不解析浏览器 User-Agent，桌面侧栏因此不显示无意义的「退出」入口。
- 若页面会话过期并导航到 `/login`，外壳注入的轻量守卫会重新访问自动登录入口。
- 关闭窗口或菜单「退出」时，外壳关闭 Node 子进程的 stdin；服务收到 EOF 后停止接收请求并关闭 PGlite，超时 5 秒才会强制结束子进程。
- 外壳在把资源目录交给 Node 前会去除 Windows `\\?\` 扩展路径前缀，确保随包的 Node 22 与 Node 26 都能正确解析服务入口。
- 服务进程异常退出时，外壳会显示错误对话框并退出；单实例插件保证第二次启动只会激活已打开窗口。
- 外部链接交给系统浏览器；WebView 只允许访问本次启动的本机回环地址。
- 与 Electron 版不同，便携包运行时不向 `%TEMP%` 自解压，不需要每次启动都展开数百 MB 文件。

## 3. 本地账号与配置

首次启动在数据目录生成 `desktop-config.json`：

```json
{
  "email": "local@pdca.local",
  "authSecret": "<64 位随机十六进制密钥>"
}
```

- 本地密码由 `authSecret` 通过 HMAC-SHA256 派生（与 Electron 版算法一致），不单独保存明文或加密密码。
- Tauri 启动时把邮箱、密钥和本次启动的随机令牌通过环境变量传给 Node 服务；Node 服务负责实际登录/注册并设置会话 Cookie。
- 不提供找回密码界面。删除配置而保留数据库会导致新密钥无法登录旧账号，因此不要把两者拆开备份或替换。
- 配置文件损坏或缺失时不会静默生成新密钥覆盖；若检测到已有 PGlite 数据但缺少配置，应用会报错并要求先从备份恢复 `desktop-config.json`。

## 4. 数据目录、菜单与备份

默认数据目录仍为 `%APPDATA%\PDCA`（`C:\Users\<用户名>\AppData\Roaming\PDCA`），可用 `PDCA_DESKTOP_DATA_DIR` 指定其他绝对路径。

| 路径 | 内容 |
|---|---|
| `pglite/` | 全部业务数据（PGlite 数据库、WAL） |
| `desktop-config.json` | 本地账号邮箱与随机 `authSecret` |
| `logs/desktop.log` | 外壳启动、窗口与退出日志 |
| `logs/server.log` | 内置服务、迁移与数据库日志 |
| WebView2 缓存目录 | Tauri 的本地应用数据目录中被 WebView2 管理的缓存，可丢弃，不参与备份 |

旧 Electron 桌面版升级时无需迁移：沿用同一数据目录和配置格式，首次用 Tauri 版启动仍会自动登录原本地账号。

应用菜单：

- **PDCA**：关于、退出。
- **数据**：打开数据目录、打开日志目录、备份说明。
- **视图**：刷新、切换全屏、放大、缩小、实际大小。

备份与恢复：

1. 通过菜单「PDCA → 退出」或关闭窗口，确认进程已结束。
2. 退出后复制整个 `%APPDATA%\PDCA` 目录；最小可用备份是 `pglite/` 加 `desktop-config.json`，两者必须成对保存。
3. 恢复时先退出应用，再用备份替换该目录（或通过 `PDCA_DESKTOP_DATA_DIR` 指向备份目录），然后重新启动。启动会自动执行未应用的迁移。
4. 不要在应用运行时复制 `pglite/`；正在写入的数据库文件可能不一致。应用不提供自动定时备份。
5. 项目内也可在「项目设置 → 数据」导出 JSON。

## 5. 开发与运行

前置要求：Node.js 22+、npm、Rust stable（1.97+）、带「使用 C++ 的桌面开发」工作负载的 Visual Studio（含 MSVC 生成工具和 Windows SDK）、Windows x64。仓库根目录先构建，再准备桌面运行时：

```bash
npm install
npm run build
cd desktop
npm install
npm run prepare:runtime
npm start
```

- `npm start` 会先运行 `prepare:runtime`，再执行 `tauri dev`。
- `prepare:runtime` 把服务端最小生产依赖、构建产物和当前构建机的 `node.exe` 整理到 `desktop/runtime`。不会包含 Vitest、Vite、Rollup、esbuild 或 React 等开发/前端依赖，也会剔除 source map 与类型声明。
- Tauri 开发态使用同一份运行时；它会在找不到资源目录时回退到 `desktop/runtime`。
- 测试用 `PDCA_DESKTOP_DATA_DIR` 指定隔离的数据目录。
- 桌面构建需要网络下载 Cargo 依赖与 Tauri 的 NSIS 工具链；首次下载后可复用缓存。终端用户运行应用不需要这些工具。

不启动窗口也可以验证运行时的完整登录链路：

```bash
npm run smoke:runtime
```

它会启动整理后的 Node 服务，验证健康检查、错误令牌被拒绝、自动登录创建会话、Web 页面可访问，以及关闭 stdin 后服务以代码 0 退出。

## 6. 构建 Windows 安装包与便携包

```powershell
cd desktop
npm run dist:win
```

该命令会运行 `prepare:runtime`、`tauri build`（NSIS 目标）和打包脚本，输出：

- `release/PDCA-<版本>-setup.exe`：按当前用户安装的安装包，普通用户权限即可。
- `release/PDCA-<版本>-portable.zip`：免安装包，包含 `PDCA.exe` 与 `runtime/`。
- 打包脚本会打印两个文件的 SHA-256；CI 还会生成 `SHA256SUMS.txt`。

当前本机构建实测（Node 26、Rust 1.101、Tauri CLI 2.13.1）；GitHub Actions 使用 Node 22，产物通常更小：

| 产物 | 大小 | 说明 |
|---|---:|---|
| 本地构建的安装包（Node 26） | 34.0 MiB | NSIS 按当前用户安装，已执行静默安装、启动与卸载验证 |
| 本地构建的便携包（Node 26） | 53.8 MiB | 解压后可直接运行，已执行真实窗口验证 |
| GitHub Release `v0.2.1` 安装包（Node 22） | 30.3 MiB | 从 Release 下载并校验摘要，已实际安装、启动与卸载验证 |
| GitHub Release `v0.2.1` 便携包（Node 22） | 48.7 MiB | 发布工作流构建；Node 22 运行时已验证真实窗口 |
| 便携包内的 `PDCA.exe` | 4.5 MiB | Tauri 外壳，不含 Chromium |
| 便携包内的运行时目录 | 137.8 MiB | 其中 Node 可执行文件约 95.5 MiB、依赖约 41.4 MiB |

作为对比，迁移前 Electron 免安装单文件为 121.5 MiB，解包后约 476.9 MiB；安装包下降约 72%。便携包使用 ZIP 压缩，比 NSIS 安装包大约 20 MiB。便携包内的运行时包含当前构建机的完整 Node 可执行文件；进一步压缩需要替换 Node 运行时并改用 SQLite，这不在本次迁移范围内。

NSIS 安装包当前**未进行代码签名**，Windows SmartScreen 可能提示未知发布者；正式分发前应配置证书并在可信环境验证。WebView2 存在性不会在打包或安装时自动检查或补装，详见第 7 节。

应用图标源文件为 `desktop/assets/icon.png` 与 `desktop/assets/icon.ico`，Tauri 使用 `desktop/src-tauri/icons/icon.ico`。

## 7. 已知限制

- 桌面版与服务器版共享完整界面，包括项目创建、成员邀请与平台管理入口；但服务只监听本机，邀请链接仅在应用运行期间对本机有效，实际是单机单用户使用。
- 依赖系统 WebView2；安装包目前使用 `webviewInstallMode: "skip"`，不会联网下载也不会离线安装 WebView2。需要完全离线且无 WebView2 的机器应在分发前预装运行时，或改用固定版本 WebView2（会显著增大体积）。
- 没有自动更新、崩溃上报、系统托盘、开机自启或系统通知；提醒仍只在界面内显示。
- 没有内置自动备份或云同步；整库备份需要先退出应用。
- 登录会话过期会自动恢复，但本地密码不对用户开放；不提供切换本地账号的能力。
- 便携包不再是单文件 exe，而是包含外壳与 `runtime/` 的 ZIP；换来的是启动时无需反复自解压。
- 构建机需要 Rust、MSVC 生成工具和 Windows SDK；不要把它们和终端用户运行时要求混为一谈。
- 单文件/安装包未签名，尚未在干净 Windows 虚拟机中由非管理员用户实测。

## 8. 已执行的验证

- `npm run verify`：类型检查、29 个服务端测试、覆盖率、构建与护栏全部通过（重复率 0.36%）。
- `npm run test:e2e`：Playwright 6 个浏览器流程全部通过（包含桌面运行模式隐藏退出入口）。
- `desktop/scripts/smoke-runtime.mjs`：最小运行时的健康检查、错误令牌拒绝、自动登录、Web 静态资源与 stdin 优雅退出全部通过。
- Rust 外壳 `cargo test --release`：5 个配置与数据保护单元测试通过（首次创建、读取旧配置字段、配置损坏不覆盖、已有数据库不生成新密钥、Windows 扩展路径规范化）。
- 最终便携包通过 WebView2 调试协议连接真实 Tauri 窗口复验：自动登录为本地用户，今日页与原生菜单正常显示，桌面侧栏不显示「退出」，并能在界面中创建任务。
- Node 22 兼容性复验：使用 Node 22.24.0 运行时与修复后的外壳启动真实 Tauri 窗口，自动登录、隐藏退出和任务创建全部通过。
- 关闭与重启：同一外壳的便携包测试中，关闭窗口后外壳与服务均以退出码 0 结束；同一数据目录重启后仍为自动登录状态，任务列表保留刚创建的验证任务。
- GitHub Release `v0.2.1`：发布工作流全部作业成功；从 Release 下载的安装包 SHA-256 与资产摘要一致，静默安装成功，安装后的 `PDCA.exe`（ProductVersion 0.2.1，内置 Node 22.24.0）完成自动登录、隐藏退出和任务创建验证，卸载后程序目录、快捷方式、注册表卸载项与测试数据均清理干净。
