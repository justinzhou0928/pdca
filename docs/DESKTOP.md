# 离线桌面版（Windows）

> 适用版本：v2。桌面版面向 Windows 10/11 x64，界面、服务端与数据库全部在本机运行，不需要网络访问业务服务。

## 1. 定位

- **同一套核心**：Tauri 2 只负责窗口、系统托盘、单实例与生命周期；业务 API、前端、数据库仍是仓库里的 `apps/server`、`apps/web`、`packages/shared` 与内置 PGlite，不维护第二套后端。
- **Rust 只存在于桌面外壳与构建阶段**：`desktop/src-tauri` 编译为 `PDCA.exe`，不再像 Electron 那样携带 Chromium。业务代码全部仍是 TypeScript；终端用户不需要安装 Rust 或 Node。
- **离线单用户工作区**：首次启动自动创建本机账号并直接进入工作台，不显示注册/登录流程；数据目录与旧 Electron 桌面版保持一致。
- **两种分发形态**：
  - `PDCA-<版本>-setup.exe`：NSIS 按当前用户安装的安装包，不需要管理员权限。
  - `PDCA-<版本>-portable.zip`：解压后直接运行 `PDCA.exe`，不安装、不提权。启动时只在当前用户 `HKCU\Software\Classes\AppUserModelId` 注册通知身份（用于系统 Toast），不写 `HKLM` 或系统目录。
- **前置条件：系统 WebView2 Runtime**：Windows 11 与多数已更新的 Windows 10 已自带。NSIS 安装包使用 `downloadBootstrapper`：目标机器缺少 WebView2 时，安装程序会联网下载并静默安装 Evergreen Runtime；**首次安装需要联网**。便携包不包含 WebView2 安装器，目标机器必须已经安装 WebView2，否则窗口无法创建。两种形态都不包含离线安装器或固定版本运行时。
- **首发范围**：Windows x64。macOS/Linux 桌面包、自动更新与云端同步不在范围内。

## 2. 运行结构

```text
PDCA.exe（Tauri 2 外壳，Rust 编译，约 4.5 MiB）
   │  1. 使用 %APPDATA%\PDCA 下的 desktop-config.json 和 PGlite 数据目录
   │  2. 生成本轮随机启动令牌与健康挑战值，删除上一次的握手文件
   │     以 PORT=0 启动内置 Node，由操作系统分配回环端口
   ▼
runtime/node.exe → runtime/apps/server/dist/index.js（现有 Hono + PGlite 服务）
   ├─ 真正 listen 后原子写入 <数据目录>\runtime-handshake.json：{ port, pid, challenge }
   ├─ 托管 runtime/apps/web/dist 静态前端
   └─ 数据写入 %APPDATA%\PDCA\pglite
   │  3. Tauri 等待握手文件，校验 challenge 与子进程 pid 属于本轮并读取实际端口；
   │     再请求 GET /api/health?challenge=<challenge>，仅当 proof 等于
   │     hex(HMAC-SHA256(启动令牌, "pdca-health:" + challenge)) 才视为就绪
   ▼
WebView2 窗口 → http://127.0.0.1:<实际端口>/（URL 中不携带令牌）
   └─ 页面加载完成后，外壳只在同一本地 origin 注入守卫脚本：初始化与每 1.5 秒检查
      GET /api/auth/get-session；没有 user 时 POST /api/desktop/session，并在请求头
      x-desktop-bootstrap-token 中携带启动令牌；成功后 reload。
      失败时用 DOM API 显示中文覆盖提示（含「重试」与日志目录），不展示服务端原始 JSON。
```

- 服务只监听 `127.0.0.1`，不对局域网开放；`PORT=0` 由操作系统分配空闲端口，避免外壳先探测端口再启动服务的竞态。实际端口只通过握手文件交给外壳。
- 启动前外壳删除旧的 `runtime-handshake.json`；若握手超时、challenge/pid 不匹配、子进程提前退出、健康检查非 200 或 `proof` 缺失/不匹配，外壳会结束 Node 子进程并显示可读错误（附 `server.log` 路径），不会打开窗口。
- 自动登录入口只接受 `POST /api/desktop/session`，令牌放在 `x-desktop-bootstrap-token` 请求头中，不再出现在 URL 或历史记录里；普通服务器部署不会注册这个路由，错误令牌返回 404。成功时返回 200 JSON 并设置会话 Cookie。
- 主窗口直接打开本地 base URL。WebView2 原生保存会话 Cookie；Cookie 过期后，守卫不再依赖 `/login` 路径判断，而是发现 `/api/auth/get-session` 没有 `user` 即重新建立会话并刷新页面，因此不会卡在登录页。
- 守卫脚本只在 `http://127.0.0.1:<实际端口>` 的页面加载完成后注入；令牌以转义后的 JS 字符串字面量嵌入（覆盖引号、反斜杠、控制字符、`<`/`>`/`&`、U+2028/2029），不写入 DOM。失败覆盖层完全用 DOM API 创建，不使用 `innerHTML`，也不显示服务端错误 JSON。
- CSP：页面响应由 Node 的 `secureHeaders` 下发严格 CSP，Tauri 的 `security.csp` 同步收紧。至少包含 `default-src 'self'`、`script-src 'self'`、`connect-src 'self'`、`img-src 'self' data: blob:`、`style-src 'self' 'unsafe-inline'`、`font-src 'self' data:`、`object-src 'none'`、`frame-ancestors 'none'`、`base-uri 'self'`、`form-action 'self'`，不含 `unsafe-eval`。守卫脚本通过 WebView2 宿主脚本注入（Tauri `eval`）执行，不受页面 CSP 的脚本源限制；实测页面内 `eval` 被 CSP 拒绝时守卫仍正常工作，因此不需要放宽 `script-src`。
- 桌面运行模式由服务端通过 `/api/setup/status` 显式返回；界面不解析浏览器 User-Agent。桌面版与 Web 共用同一套页面和顶栏（搜索 + 提醒铃铛），不显示原生应用菜单栏；桌面专属能力集中放在左下角账户菜单：「本地数据与备份…」打开设置弹窗（数据目录、日志目录、备份说明、关于），「退出应用」替代 Web 版的「退出登录」。`/api/setup/status` 仅在桌面运行时额外返回 `dataDir` 与 `logDir`，Web 版不返回。
- 点击窗口关闭按钮（X）或 Alt+F4 时，外壳只隐藏主窗口并保留托盘图标与本地服务，应用继续运行；左键点击托盘图标或再次启动应用会恢复并聚焦窗口。只有账户菜单「退出应用」或托盘右键菜单「退出」才真正退出：账户菜单销毁主窗口后由 Tauri 触发退出；托盘「退出」直接结束应用；两者都会停止本地服务。服务端通过关闭 Node 子进程的 stdin 优雅退出：服务收到 EOF 后停止接收请求并关闭 PGlite，超时 5 秒才会强制结束子进程。若托盘创建失败，则退化为关闭窗口即退出，避免窗口隐藏后无法恢复。
- 外壳在把资源目录交给 Node 前会去除 Windows `\\?\` 扩展路径前缀，确保随包的 Node 22 与 Node 26 都能正确解析服务入口。
- 服务进程异常退出时，外壳会显示错误对话框并退出；单实例插件保证第二次启动会激活已打开窗口（包括从托盘隐藏状态恢复）。
- 导航白名单解析 URL 后精确比较 scheme/host/port，且拒绝带 userinfo 的 URL（包括 `http://127.0.0.1:<端口>@evil.example` 这类伪装）；WebView 只允许本轮 `http://127.0.0.1:<实际端口>` 与 `about:blank`。其他 `http(s)` 链接交给系统浏览器，其他 scheme 一律拒绝。
- 与 Electron 版不同，便携包运行时不向 `%TEMP%` 自解压，不需要每次启动都展开数百 MB 文件。
- 主窗口加载的是本地服务提供的 `http://127.0.0.1:<端口>` 页面，在 Tauri ACL 中属于远程来源。`capabilities/default.json` 通过 `notification:default` 加 `remote.urls: ["http://127.0.0.1:*"]` 授权通知能力；缺少 `remote.urls` 时 `plugin:notification|notify` 会被 ACL 拒绝。

## 3. 本地账号与配置

首次启动在数据目录生成 `desktop-config.json`：

```json
{
  "email": "local@pdca.local",
  "authSecret": "<64 位随机十六进制密钥>"
}
```

- 本地密码由 `authSecret` 通过 HMAC-SHA256 派生（与 Electron 版算法一致），不单独保存明文或加密密码。
- 配置文件先写同目录临时文件 `.desktop-config.json.<随机>.tmp`，`sync_all` 落盘后再 `rename` 原子替换目标；保存失败会清理临时文件，避免留下半写配置。
- 加载规则：
  - JSON 损坏或缺少 `email` / `authSecret`，且数据目录中没有 `pglite/PG_VERSION`：旧文件保留为 `desktop-config.json.corrupt-<毫秒时间戳>`（同名时追加序号），随后生成新的 32 字节随机十六进制 `authSecret` 配置；首次启动（无配置、无数据库）仍直接生成。
  - JSON 损坏或缺少字段但已有数据库，或配置缺失但已有数据库：拒绝启动并提示从备份恢复，不移动、不覆盖旧文件，也不会生成新密钥。
  - 配置格式与 Electron 正式版一致（只保存 `email` 与 `authSecret`）；Rust 层只校验字段非空，`authSecret` 的强度由 Node 服务在启动时统一校验：少于 32 字节、模板化或低熵的密钥会拒绝启动，不会自动替换已有数据库的密钥。
- Tauri 启动时把邮箱、密钥、本轮随机启动令牌、健康挑战值和握手文件路径通过环境变量传给 Node 服务；Node 服务负责实际登录/注册并设置会话 Cookie。
- 不提供找回密码界面。删除配置而保留数据库会导致新密钥无法登录旧账号，因此不要把两者拆开备份或替换。
- `desktop-config.json.corrupt-*` 仅用于事后排查；确认无需恢复后可手动删除。若已生成新配置和新数据库，不要再用旧数据库搭配新密钥。

## 4. 数据目录、账户菜单与备份

默认数据目录仍为 `%APPDATA%\PDCA`（`C:\Users\<用户名>\AppData\Roaming\PDCA`），可用 `PDCA_DESKTOP_DATA_DIR` 指定其他绝对路径。

| 路径 | 内容 |
|---|---|
| `pglite/` | 全部业务数据（PGlite 数据库、WAL） |
| `desktop-config.json` | 本地账号邮箱与随机 `authSecret` |
| `desktop-config.json.corrupt-<timestamp>` | 配置损坏且无数据库时自动保留的旧配置，不参与正常启动 |
| `runtime-handshake.json` | 每次启动由 Node 写入的握手文件（实际端口、PID、challenge）；正常退出时删除，下次启动前也会清理，不参与备份 |
| `logs/desktop.log` | 外壳启动、窗口与退出日志；写前按大小轮转，超过 5 MiB 时保留 `.1`、`.2`、`.3` 三份备份 |
| `logs/server.log` | 内置服务、迁移与数据库日志 |
| WebView2 缓存目录 | Tauri 的本地应用数据目录中被 WebView2 管理的缓存，可丢弃，不参与备份 |

`logs/desktop.log` 由 Rust 外壳写入：每条日志写入前检查当前文件大小，若追加该行会超过 5 MiB（`5 * 1024 * 1024` 字节），先把 `.2` 轮转为 `.3`、`.1` 轮转为 `.2`、当前文件轮转为 `.1`（最多保留 3 份备份），再写新文件。`logs/server.log` 由 Node 进程写入标准输出/错误，外壳按行转发到日志文件，并在每次写入前按同一 5 MiB / 保留 3 份的策略轮转；stdout 与 stderr 共用一个写锁，避免两路线程交错写坏单行。

使用 `email` / `authSecret` 配置的旧 Electron 桌面版升级时无需迁移：沿用同一数据目录和配置格式，首次用 Tauri 版启动仍会自动登录原本地账号。更早的预发布配置若把独立密码写入 `password` / `passwordEncrypted`，本版本不读取这些字段（不提供旧格式兼容层）。

界面入口：

- **账户菜单**（左下角用户卡片）：显示当前用户与语言。桌面版提供「本地数据与备份…」和「退出应用」；Web 版提供「退出登录」。设置弹窗展示数据目录与日志目录（可在资源管理器中打开），并提供备份与恢复说明和关于信息。
- **系统托盘**：左键点击恢复并聚焦主窗口；右键菜单提供「打开主窗口」和「退出」。
- **不再提供原生应用菜单栏**：原「PDCA / 数据 / 视图」菜单已移除，使桌面窗口的主体界面与 Web 一致；刷新、全屏与缩放由 WebView2 默认快捷键处理（如 F5、F11、Ctrl+加号/减号/0）。
- **打开目录的权限范围**：设置弹窗通过 Tauri opener 的受限权限只允许打开 `$DATA/PDCA`、`$DATA/PDCA/logs` 及 `$DATA/PDCA/**`（Windows 上 `$DATA` 为 `%APPDATA%`），不授予任意路径打开权限；弹窗也不提供删除或重置数据。

备份与恢复：

1. 通过账户菜单「退出应用」或托盘右键菜单「退出」真正退出，确认进程已结束；仅关闭窗口只会隐藏到托盘。
2. 退出后复制整个 `%APPDATA%\PDCA` 目录；最小可用备份是 `pglite/` 加 `desktop-config.json`，两者必须成对保存。
3. 恢复时先退出应用，再用备份替换该目录（或通过 `PDCA_DESKTOP_DATA_DIR` 指向备份目录），然后重新启动。启动会自动执行未应用的迁移。
4. 不要在应用运行时复制 `pglite/`；正在写入的数据库文件可能不一致。应用不提供自动定时备份。
5. 项目内也可在「项目设置 → 数据」导出 JSON。

## 5. 开发与运行

前置要求：Node.js **22.24.0**（构建时与 `.node-version` 精确一致；发布工作流强制）、npm 11.20.0、Rust 1.101.0（见 `rust-toolchain.toml`）、带「使用 C++ 的桌面开发」工作负载的 Visual Studio（含 MSVC 生成工具和 Windows SDK）、Windows x64。仓库根目录先构建，再准备桌面运行时：

```bash
npm ci
npm run build
cd desktop
npm ci
npm run prepare:runtime
npm start
```

- `npm start` 会先运行 `prepare:runtime`，再执行 `tauri dev`。
- `npm run build` 在根目录写入 `.build-stamp.json`（输入源码与锁文件的哈希、三份 dist 的哈希）。`prepare:runtime` 会校验构建戳：缺少构建戳、源码/锁文件变化而 dist 未重建、或 dist 被手工改动都会失败，从而拒绝打包旧前端/服务端。
- `prepare:runtime` 按提交在仓库中的 `desktop/runtime-lock.json` 执行 `npm ci --omit=dev`，只安装服务端生产依赖；该锁的根依赖必须与 `apps/server/package.json` 完全一致，否则失败。服务端依赖变化时运行 `node desktop/scripts/prepare-runtime.mjs --update-lock` 重新生成锁并提交。不会包含 Vitest、Vite、Rollup、esbuild 或 React 等开发/前端依赖，也会剔除 source map 与类型声明。
- 复制的是当前 Node 可执行文件；默认要求其版本与 `.node-version` 精确相等。仅本地开发可通过 `PDCA_DESKTOP_ALLOW_NODE_MISMATCH=1` 跳过（会打印警告，发布构建不设置该变量）。
- `runtime/runtime-manifest.json` 记录运行时版本、源码/产物/锁文件哈希、Node 版本与可执行文件 SHA-256；`smoke:runtime` 会校验 Node 哈希与版本要求。
- Tauri 开发态使用同一份运行时；它会在找不到资源目录时回退到 `desktop/runtime`。
- 测试用 `PDCA_DESKTOP_DATA_DIR` 指定隔离的数据目录。
- 真实 WebView 验证可给 WebView2 设置 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<端口>`，再用 Playwright 的 `chromium.connectOverCDP` 检查自动登录、CSP、Cookie 过期恢复与失败重试。
- 桌面构建需要网络下载 Cargo 依赖与 Tauri 的 NSIS 工具链；首次下载后可复用缓存。终端用户运行应用不需要这些工具。

不启动窗口也可以验证运行时的完整登录链路：

```bash
npm run smoke:runtime
```

脚本先校验 `runtime-manifest.json` 的 Node 版本/哈希，然后以与外壳相同的方式启动服务：`PORT=0`、本轮 `PDCA_DESKTOP_HEALTH_CHALLENGE`、`PDCA_DESKTOP_HANDSHAKE_FILE` 和 `PDCA_DESKTOP_BOOTSTRAP_TOKEN`，不设置 `BETTER_AUTH_URL`。它验证握手文件（challenge、pid、实际端口）、`/api/health?challenge=...` 的 HMAC proof（普通 `/api/health` 不返回 proof）、错误令牌返回 404、`POST /api/desktop/session` + 请求头 bootstrap 建立会话、两次 bootstrap 都可用、Web 页面及其 CSP 响应头可访问，以及关闭 stdin 后服务以代码 0 退出并删除握手文件。

Rust 单测（握手解析与端口、HMAC/proof、导航同源判断、配置原子写与损坏恢复、日志轮转、守卫脚本字符串转义）：

```bash
cargo test --manifest-path desktop/src-tauri/Cargo.toml
```

## 6. 构建 Windows 安装包与便携包

```powershell
cd desktop
npm run dist:win
```

该命令会运行 `prepare:runtime`、`tauri build`（NSIS 目标）和打包脚本，输出：

- `release/PDCA-<版本>-setup.exe`：按当前用户安装的安装包，普通用户权限即可。
- `release/PDCA-<版本>-portable.zip`：免安装包，包含 `PDCA.exe` 与 `runtime/`。
- 打包脚本会打印两个文件的 SHA-256；CI 还会生成 `SHA256SUMS.txt`。

本机构建实测（Node 22.24.0、Rust 1.101、Tauri CLI 2.13.1；仅本地验证）：

| 产物 | 大小 | 说明 |
|---|---:|---|
| 本地构建 0.3.1 安装包（Node 22.24.0） | 31.9 MiB | NSIS 按当前用户安装；干净机器安装/卸载仍待补验 |
| 本地构建 0.3.1 便携包（Node 22.24.0） | 51.6 MiB | 由同一 release 可执行文件与运行时打包 |
| GitHub Release `v0.2.1` 安装包（Node 22） | 30.3 MiB | 从 Release 下载并校验摘要，已实际安装、启动与卸载验证 |
| GitHub Release `v0.2.1` 便携包（Node 22） | 48.7 MiB | 发布工作流构建；Node 22 运行时已验证真实窗口 |
| 便携包内的 `PDCA.exe` | 4.5 MiB | Tauri 外壳，不含 Chromium |
| 便携包内的运行时目录 | 137.8 MiB | 其中 Node 可执行文件约 95.5 MiB、依赖约 41.4 MiB |

作为对比，迁移前 Electron 免安装单文件为 121.5 MiB，解包后约 476.9 MiB；安装包下降约 72%。便携包使用 ZIP 压缩，比 NSIS 安装包大约 20 MiB。便携包内的运行时包含当前构建机的完整 Node 可执行文件；进一步压缩需要替换 Node 运行时并改用 SQLite，这不在本次迁移范围内。

本地直接运行 `npm run dist:win` 生成的安装包可用于本地验证。正式发布由发布工作流从同一源码构建，并生成 SPDX SBOM、SHA-256 与 GitHub build provenance。

应用图标源文件为 `desktop/assets/icon.png` 与 `desktop/assets/icon.ico`，Tauri 使用 `desktop/src-tauri/icons/icon.ico`。

## 7. 已知限制

- 桌面版与服务器版共享完整界面，包括项目创建、成员邀请与平台管理入口；但服务只监听本机，邀请链接仅在应用运行期间对本机有效，实际是单机单用户使用。
- 依赖系统 WebView2；NSIS 安装包使用 `webviewInstallMode: "downloadBootstrapper"`，缺少运行时的机器首次安装需要联网下载 Evergreen Bootstrapper。便携包不包含 WebView2 安装器；完全离线且无 WebView2 的机器需要预先安装或后续改用固定版本 WebView2（会显著增大体积）。
- 没有自动更新、崩溃上报或开机自启。关闭主窗口只隐藏到系统托盘，应用仍在后台运行（本地服务与到期提醒轮询保持）；要完全退出请使用账户菜单「退出应用」或托盘右键菜单「退出」。到期提醒可通过 Tauri 官方通知插件发送系统通知，但仅在应用运行且系统授予通知权限时生效；退出应用后没有后台定时通知。
- Windows Toast 需要 AppUserModelID 解析。NSIS 安装版通过指向 `PDCA.exe` 的开始菜单快捷方式注册；便携版启动时在当前用户注册表 `HKCU\Software\Classes\AppUserModelId\com.pdca.workbench` 写入 `DisplayName`、`IconUri` 和 `ShowInSettings`。两种形态都不需要管理员权限；如果用户关闭系统通知或注册失败，界面内提醒仍可用。
- 没有内置自动备份或云同步；整库备份需要先完全退出应用（账户菜单「退出应用」或托盘右键「退出」），仅关闭窗口不够。
- 登录会话过期会自动恢复，但本地密码不对用户开放；不提供切换本地账号的能力。
- 便携包不再是单文件 exe，而是包含外壳与 `runtime/` 的 ZIP；换来的是启动时无需反复自解压。
- 构建机需要 Rust、MSVC 生成工具和 Windows SDK；不要把它们和终端用户运行时要求混为一谈。
- 干净 Windows 虚拟机与非管理员用户安装/升级/卸载矩阵仍需在干净环境执行。

## 8. 已执行的验证

- `npm run verify`（2026-12-29 发布前复核后最终）：类型检查、Biome lint/format（173 个源码文件，0 诊断）、服务端 23 个文件 / 78 条测试与覆盖率（Statements 79.97%、Branches 66.95%、Functions 79.49%、Lines 85.26%）、前端 16 个文件 / 45 条测试、构建与构建戳、版本/配置校验（含环境变量交叉校验与官方 actionlint v1.7.12）、护栏全部通过（重复率 0.44%）。
- `npm run test:e2e`：Playwright 7 条浏览器流程全部通过（安装/管理员、邀请、任务、检查关闭重开、日历周期与提醒、桌面运行模式隐藏退出入口、UTC 浏览器创建定期任务）。
- 运行时冒烟：`desktop/scripts/smoke-runtime.mjs` 通过（PORT=0 握手、健康 challenge 的 HMAC proof、错误令牌拒绝、POST bootstrap 两次可用、Web 资源与 CSP、stdin 优雅退出）；运行时由 Node 22.24.0 精确生成，`runtime-manifest.json` 记录 Node 版本与 SHA-256 并由冒烟测试校验。
- Rust 外壳：24 条单元测试通过（握手解析/HMAC、导航同源、配置原子写与损坏恢复、桌面日志与 `server.log` 轮转、守卫脚本转义）。
- 真实 Tauri 0.3.0 release：通过 WebView2 调试协议连接真实窗口，自动登录为 `local@pdca.local`；清 Cookie 并 reload 后路径仍为 `/today`，项目切换器可见，Cookie 过期自动恢复成功；`bootstrapTokenInUrl:false`；服务端日志确认 `POST /api/desktop/session` 200。
- 0.3.0 安装包静默安装到隔离目录成功；安装后的 `PDCA.exe` 使用内置运行时（未设置 `PDCA_DESKTOP_RUNTIME_DIR`，`runtime-manifest.json` 为 Node 22.24.0 `exactMatch:true`）再次通过上述 WebView 验证。本机执行静默卸载时卸载器未正常退出，已手动清理安装目录、开始菜单快捷方式和卸载注册表项；干净机器上的卸载/升级矩阵仍需在干净环境补验。
- 本机构建产物：`PDCA-0.3.0-setup.exe` 31.4 MiB、`PDCA-0.3.0-portable.zip` 50.0 MiB；便携包由同一 release 与运行时打包。
- 0.3.0 边界收紧与通知身份（2026-12-29）：`npm run verify` 通过（服务端 25 个文件 / 81 条测试，前端 17 个文件 / 48 条测试）；E2E 12 条通过（提醒中心只提供打开/稍后/知道了且不改变任务状态、打开导引到任务详情、今日安排不直接完成任务）。当前用户 NSIS 静默安装到 `%LOCALAPPDATA%\PDCA`、无需管理员，安装版静默卸载成功。安装版与便携版启动时通过 `HKCU\Software\Classes\AppUserModelId\com.pdca.workbench` 注册通知身份（失败只写日志、不阻塞启动，界面内提醒仍可用）；本机自动化宿主禁止自编译子进程写 HKCU 且 WinRT Toast 返回 0x80073D54，真实标准用户下的系统 Toast 弹窗仍需在普通交互桌面复核。
- 0.3.0 系统托盘：Tauri release 构建与打包通过；在隔离数据目录的便携实例上实测，关闭主窗口后窗口隐藏、`PDCA.exe` 与内置 Node 服务继续运行，进程中存在托盘图标窗口（Tauri `tray-icon`）。Windows 11 默认将新托盘图标放入右下角 `^` 溢出区；托盘的左键恢复、右键打开/退出为标准 Tauri 托盘事件处理，测试实例已清理。
- 0.3.0 桌面界面统一（2026-12-29）：移除原生菜单栏；账户菜单新增「本地数据与备份…」「退出应用」，设置弹窗显示数据目录、日志目录、备份与恢复说明、关于。`npm run verify` 通过（服务端 25 个文件 / 82 条测试，前端 17 个文件 / 48 条测试）；E2E 13 条通过；Rust 外壳 24 条单元测试通过。真实 Tauri release 验证：主窗口 `GetMenu` 为空；顶栏只有搜索框与提醒铃铛，没有桌面专属按钮；账户菜单打开设置弹窗并显示 `%APPDATA%\PDCA` 与 `logs` 路径；「打开目录」通过受限 opener 权限成功打开资源管理器（scope 使用 `$DATA/PDCA`）；「退出应用」后 `PDCA.exe` 与内置 Node 服务均退出；关闭窗口隐藏到托盘、第二次启动恢复窗口仍正常。测试期间未留下进程、调试端口或环境变量。
- 0.3.1 发布准备（2026-12-29）：版本统一为 `0.3.1`（`validate:version` 11 个来源通过）；`npm run verify` 通过（服务端 25 个文件 / 82 条测试，前端 17 个文件 / 48 条测试）；E2E 13 条、Rust 外壳 24 条、运行时冒烟测试均通过；Tauri release 重新构建并打包，`PDCA.exe` 的 FileVersion / ProductVersion 为 0.3.1。产物：`PDCA-0.3.1-setup.exe`（33,447,933 字节，SHA-256 `a3be4948ec277a07464c7d32c8f1ef010ec2ba38f1a0d4e36c7c221e080b89eb`）、`PDCA-0.3.1-portable.zip`（54,122,153 字节，SHA-256 `a4efa6733d4b1512e5bb4839a375144c76dea3a75dbfdcbb7ad106b18a3f353a`）。
- 历史记录：v0.2.1 正式安装包已从 Release 下载、校验摘要、静默安装、自动登录、隐藏退出、任务创建与卸载清理；本地 Node 26 构建曾完成真实窗口验证。
- GitHub Release `v0.2.1`：发布工作流全部作业成功；从 Release 下载的安装包 SHA-256 与资产摘要一致，静默安装成功，安装后的 `PDCA.exe`（ProductVersion 0.2.1，内置 Node 22.24.0）完成自动登录、隐藏退出和任务创建验证，卸载后程序目录、快捷方式、注册表卸载项与测试数据均清理干净。
- GitHub Release `v0.3.0`（2026-12-29，run 52438744223）：Release 工作流 Verify and E2E、Windows 构建、Linux 容器、GitHub Release 四个作业全部成功；附件 `PDCA-0.3.0-setup.exe`（32,967,838 字节）、`PDCA-0.3.0-portable.zip`（52,395,709 字节）、运行时 SPDX SBOM、`SHA256SUMS.txt`、`container-digest.txt` 已发布；容器多架构构建、cosign 签名与推后 smoke（首次安装、`livez`、`setup/apply`、`readyz`）通过。用户所有的私有仓库不支持 Windows artifact attestation，该步骤按条件跳过。
