# 离线桌面版（Windows）

> 适用版本：v2。首个桌面版本面向 Windows 10/11 x64，界面、服务端与数据库全部在本机运行，不需要网络。

## 1. 定位

- **同一套核心**：Electron 只负责窗口与生命周期；业务 API、前端、数据库仍是仓库里的 `apps/server`、`apps/web`、`packages/shared` 与内置 PGlite，不维护第二套后端。
- **离线单用户工作区**：首次启动自动创建本机账号并直接进入工作台，不显示注册/登录流程，侧栏不显示「退出」。项目、目标、任务、检查、日历与周检查功能与 Web 版一致。
- **与服务器版不自动同步**：桌面数据只保存在本机；跨设备可使用项目 JSON 导出，或按第 4 节整库备份/恢复。多人协作请使用 [Linux 服务器版](DEPLOY.md)。
- **免安装、普通用户可运行**：Windows x64 单文件 `PDCA-<版本>-portable.exe` 下载后双击即可使用；无需安装、无需管理员权限，不写 `Program Files`、注册表或系统服务。权限清单为 `asInvoker`，便携启动器使用 `requestExecutionLevel user`。
- **首发范围**：Windows x64 免安装单文件。macOS/Linux 桌面包、自动更新、代码签名、系统级通知与云端同步不在首版范围内。

## 2. 运行结构

```text
PDCA-<版本>-portable.exe（免安装自解压启动器，不请求管理员权限）
   │  解包到当前用户的 %TEMP%\<构建标识>\，退出后清理
   ▼
PDCA 工作台.exe（Electron 主进程 desktop/main.cjs，普通用户权限运行）
   │  1. 选择本机回环地址上的空闲端口
   │  2. 用 ELECTRON_RUN_AS_NODE=1 启动内置服务
   ▼
runtime/apps/server/dist/index.js（同一套 Hono + PGlite 服务）
   ├─ 托管 runtime/apps/web/dist 静态前端
   └─ 数据写入 %APPDATA%\PDCA\pglite
   │  3. 主进程等待 /api/health，再用本机账号建立会话
   ▼
BrowserWindow 加载 http://127.0.0.1:<临时端口>/
```

- 服务只监听 `127.0.0.1`，不对局域网开放；每次启动使用新的临时端口。
- 主进程启动后等待健康检查，再把会话 cookie 写入窗口，因此不会先出现登录页。
- 窗口最小 1024×700；外部链接交给系统浏览器；单实例锁保证不会同时运行两份。
- 免安装单文件每次启动都要解包到当前用户的临时目录，首次启动还需要初始化 PGlite，通常需要数秒到几十秒（受磁盘与安全软件扫描影响）；解包目录在应用退出后自动删除。
- 应用不依赖固定的安装路径，可以从任意可读目录运行；每个 Windows 用户使用自己的 `%APPDATA%\PDCA` 数据目录，互不影响，也不需要写入共享目录。
- 关闭窗口或菜单「退出」时，主进程通过 IPC 通知服务优雅停止并关闭 PGlite；5 秒未退出则强制结束子进程。
- 若会话过期或窗口被导航到登录页，主进程会自动重新建立本地会话并返回今日页。

## 3. 本地账号与配置

首次启动生成 `desktop-config.json`：

```json
{
  "email": "local@pdca.local",
  "authSecret": "<64 位随机十六进制密钥>"
}
```

- 本地密码由 `authSecret` 通过 HMAC-SHA256 派生，**不单独保存明文或加密密码**；每次启动先用该账号登录，账号不存在时自动注册为「本地用户」。
- `authSecret` 也是 Better Auth 的签名密钥。请把 `desktop-config.json` 视为敏感文件，不要发送给他人或提交到版本库。
- 不提供找回密码界面。删除配置而保留数据库会导致新密钥无法登录旧账号，因此不要把两者拆开备份或替换。

## 4. 数据目录、菜单与备份

默认数据目录为 `%APPDATA%\PDCA`（即 `C:\Users\<用户名>\AppData\Roaming\PDCA`），可用 `PDCA_DESKTOP_DATA_DIR` 指定其他绝对路径（测试或便携场景）。

| 路径 | 内容 |
|---|---|
| `pglite/` | 全部业务数据（PGlite 数据库、WAL） |
| `desktop-config.json` | 本地账号邮箱与随机 `authSecret` |
| `logs/desktop.log` | 主进程启动、退出与恢复日志 |
| `logs/server.log` | 内置服务、迁移与数据库日志 |
| 其他目录 | Electron/Chromium 的缓存、会话存储等，可丢弃 |

应用菜单：

- **PDCA**：关于、退出。
- **数据**：打开数据目录、打开日志目录、备份说明。
- **视图**：刷新、全屏、缩放。

备份与恢复：

1. 通过菜单「PDCA → 退出」或关闭窗口，确认进程已结束。
2. 退出后复制整个 `%APPDATA%\PDCA` 目录；最小可用备份是 `pglite/` 加 `desktop-config.json`，两者必须成对保存。
3. 恢复时先退出应用，再用备份替换该目录（或通过 `PDCA_DESKTOP_DATA_DIR` 指向备份目录），然后重新启动。启动会自动执行未应用的迁移。
4. 不要在应用运行时复制 `pglite/`；正在写入的数据库文件可能不一致。应用不提供自动定时备份。
5. 项目内也可在「项目设置 → 数据」导出 JSON。

## 5. 开发与运行

前置要求：Node.js 22+、npm、Windows x64。仓库根目录先构建，再准备桌面运行时：

```bash
npm install
npm run build
cd desktop
npm install
npm run prepare:runtime
npm start
```

- `prepare:runtime` 会把三个 workspace 的构建产物与生产依赖整理到 `desktop/runtime`（不包含 Electron 开发依赖），开发启动与免安装产物使用同一份运行时。
- 依赖安装需要网络；安装完成后，应用运行不访问外网。
- 若 Electron 二进制未下载，可设置镜像后手动安装：

  ```powershell
  $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
  node node_modules\electron\install.js
  ```

- 若终端中全局设置了 `ELECTRON_RUN_AS_NODE=1`（某些 Node 宿主环境会这样设置），Electron 会被当作普通 Node 执行并报 `app.setPath` 相关错误。启动前清除该变量：

  ```powershell
  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  npm start
  ```

测试用的环境变量：`PDCA_DESKTOP_DATA_DIR`（数据目录）、`TZ`（业务时区，默认 `Asia/Shanghai`）。端口由应用自动选择，不能固定指定。

## 6. 构建 Windows 免安装版

```powershell
cd desktop
npm run dist:win
```

该命令会重新运行 `prepare:runtime`，再由 electron-builder 的 `portable` 目标生成：

- `release/PDCA-0.1.0-portable.exe`：交给用户的免安装单文件，普通用户双击即可运行；不需要安装、卸载或管理员权限。
- `release/win-unpacked/`：electron-builder 生成的未压缩目录，用于调试或免解包直接运行 `PDCA 工作台.exe`。

首次打包需要下载 Electron 与便携包工具链（NSIS 压缩器）；网络受限时可使用镜像：

```powershell
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder-binaries/"
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
npm run dist:win
```

免安装文件当前**未进行代码签名**，Windows SmartScreen 可能提示未知发布者；正式分发前应配置证书并在可信环境验证。体积约 127 MB，主要来自 Electron 运行时与生产依赖。普通用户可以运行，但企业终端的 AppLocker、软件限制策略或安全软件仍可能阻止未签名可执行文件，这属于组织策略，应用无法绕过。

推送到 `v*` tag 后由 GitHub Actions 自动构建并发布，见 [发布与 CI/CD](RELEASE.md)。

应用图标源文件为 `desktop/assets/icon.png` 与多尺寸 `desktop/assets/icon.ico`。

## 7. 已知限制

- 桌面版与服务器版共享完整界面，包括项目创建、成员邀请与平台管理入口；但服务只监听本机，邀请链接仅在应用运行期间对本机有效，实际是单机单用户使用。
- 没有自动更新、崩溃上报、系统托盘、开机自启或系统通知；提醒仍只在界面内显示。
- 没有内置自动备份或云同步；整库备份需要先退出应用。
- 登录会话过期会自动恢复，但本地密码不对用户开放；不提供切换本地账号的能力。
- 每次启动都需要解包到 `%TEMP%`；若临时目录被安全策略重定向或禁止执行，可能无法启动。单文件未签名，尚未在干净 Windows 虚拟机中由非管理员用户实测；自动化验证覆盖了开发态窗口、免安装产物与重启持久化（见下）。

## 8. 已执行的验证

- 开发态 Electron：自动登录进入今日页、菜单结构、数据目录/日志/备份说明、单实例锁、IPC 优雅退出、重启后数据仍在、配置不落盘密码、回到登录页自动恢复会话。
- 免安装单文件构建成功（`portable` 目标，无签名，约 127 MB）；外层便携启动器与内层应用 exe 的权限清单均为 `asInvoker`，未发现 `requireAdministrator` 或 `highestAvailable`。
- 以普通启动方式运行免安装单文件：成功解包到 `%TEMP%`、自动登录、显示本地用户、写入任务并在任务页可见；关闭后服务收到 IPC 停止指令，临时解包目录被清理，无残留进程。
- Web 版 `npm run verify` 与 Playwright E2E 在服务器静态托管改动后通过（见提交说明）。
