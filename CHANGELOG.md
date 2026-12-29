# 变更日志

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本遵循语义化版本。

## [0.3.1] - 2026-12-29

### Added

- 中英文一等国际化：接入 i18next + react-i18next + ICU，界面文案集中到 `apps/web/src/i18n/locales/{en,zh-CN}`；登录、安装、邀请、工作台和无障碍标签全部本地化。新增登录页、安装向导的语言切换，以及工作台左下角账户菜单中的语言选项，已登录用户的语言偏好保存到 `auth.user.locale`。
- 日期、数字和周起始日按 locale 渲染；FullCalendar 使用对应语言包；实例默认语言由 `PDCA_DEFAULT_LOCALE` 配置（默认 `en`）。
- 全局提醒中心：顶部铃铛打开跨日期的到期提醒列表，只提供打开任务（导引到任务详情）、稍后 10 分钟和知道了/标记已读；不直接完成任务；修复提醒数量与可见列表不一致的问题。
- 今日页顶部「新建任务」会带入当前选中日期；当天安排只展示日程、打开任务和编辑任务，并处理提醒，不在面板内提供新建或完成入口。
- 目标负责人可在新建/编辑表单中设置；目标摘要返回最新检查对应的后续任务，写检查时展示上一轮决策、下一步与后续任务状态。
- 关闭目标前展示影响摘要（将取消的未完成任务、将停用的定期系列），通过 Radix AlertDialog 确认后才提交。
- 定期任务支持“此次及未来”修改标题、描述、负责人与提醒，以及停止整个系列（取消未完成实例）。
- Windows 桌面版接入 Tauri 官方通知插件：应用运行时轮询到期提醒并发送系统通知，按 `(reminderId, remindAt)` 去重；通知权限显式覆盖本地服务页面来源 `http://127.0.0.1:*`；安装版由开始菜单快捷方式注册 AppUserModelID，便携版在当前用户 `HKCU\Software\Classes\AppUserModelId` 注册通知身份，均不需要管理员。新增功能边界与权限说明 [docs/features/feature-boundaries.md](docs/features/feature-boundaries.md)。
- Windows 桌面版新增系统托盘：关闭主窗口（X / Alt+F4）默认隐藏到托盘，本地服务与到期提醒轮询继续运行；左键点击托盘图标恢复窗口，再次启动应用也会恢复已隐藏窗口；右键菜单提供「打开主窗口」和「退出」。
- 新增部署文档和模板中的 `PDCA_DEFAULT_LOCALE`，并接入两个 Compose 文件。

### Changed

- 桌面 Tauri 产品名改为纯 ASCII 的 `PDCA`，未重命名的原始构建文件名不再包含中文；发布产物继续使用 `PDCA-<版本>-setup.exe` 与 `PDCA-<版本>-portable.zip`，主程序为 `PDCA.exe`。
- README 顶部版本徽章由过期的 `v2` 更新为 `0.3.0`，并纳入 `set-version` 版本同步与校验来源。
- 目标卡片和侧栏将指标进度改称“目标达成度”，避免与任务完成率混淆；全局搜索暂明确为“搜索目标”，不再承诺搜索任务与动态。
- 审核人字段保留在数据模型中，但真实评审流程实现前从界面移除。
- Activity 响应增加结构化 `data`，前端按语言和状态字段自行本地化摘要；服务端 `summary` 保留为兼容回退。
- README 与产品文档移除“中文优先”定位，改为自托管、跨语言工具。
- 收拢通知/提醒边界：提醒中心、今日安排栏和系统通知不再直接完成任务，提醒只管理自身状态（稍后/已读）；任务完成与重开只在任务域内执行并继续由 `work_item:update` 校验。
- 工作台的语言切换从侧栏底部独立下拉收进左下角账户菜单（用户卡片），登录/安装等公共页面仍位于右上角。
- Windows 桌面版移除原生菜单栏（原「PDCA / 数据 / 视图」），主体界面与 Web 一致，顶栏保持搜索 + 提醒铃铛；桌面专属入口收进左下角账户菜单：「本地数据与备份…」打开设置弹窗，显示数据目录与日志目录并可在资源管理器中打开，包含备份与恢复说明和关于信息；「退出应用」替代 Web 版的「退出登录」；托盘右键「退出」保留。`/api/setup/status` 在桌面运行时额外返回 `dataDir` 与 `logDir`，Web 不返回。

### Known limitations

- Web 端任务提醒在界面内显示；桌面系统通知仅在 Windows 桌面版应用运行时生效；不提供邮件通知/找回密码，Web Push/ICS 尚未实现。
- 定期系列“此次及未来”暂只修改标题、描述、负责人和提醒，不支持修改时间安排与重复规则。

## [0.3.0] - 2026-12-28

本版本是工业级审计整改版本，未改变产品需求边界。

### Security

- 安装向导与数据库选择接口要求一次性 `X-Setup-Token`；管理员只能由受保护的安装或桌面引导流程创建，普通注册不再自动提权。
- 启动时对缺失、模板化或低熵的 `BETTER_AUTH_SECRET` 失败关闭；仅显式 `PDCA_INSECURE_DEV=1` 的开发环境使用开发密钥。
- 支持 `PDCA_ALLOW_REGISTRATION=false` 关闭自助注册；桌面版始终拒绝公开注册。
- 统一 Hono body limit、Origin/CSRF 校验与基于 socket/受信代理 CIDR 的客户端 IP 规范化；移除对客户端转发头的盲信。
- 桌面启动改为 `PORT=0` + 握手文件 + 健康挑战 HMAC 证明；bootstrap 令牌只通过请求头交换，不进入 URL。
- 所有权转移改为管理员发起的一次性令牌，由目标账号确认后生效；删除旧的无确认转移接口。
- 发布工作流生成 SPDX SBOM、SHA-256 与 OIDC build provenance；GitHub Actions 固定提交 SHA。

### Added

- 后台周期任务调度器（有界 30 天回补 / 90 天预生成、`materialized_until` 游标）与只读日历查询。
- 检查提交 `clientRequestId` 幂等键；重复提交返回同一条检查、Activity 与后续任务。
- 结构化 JSON 日志、Prometheus `/metrics`、`/api/livez` 与 `/api/readyz` 分离；`/metrics` 默认仅回环或 Bearer 令牌可访问。
- `npm run validate:config`、`npm run validate:version`、`set-version` 单一版本源；`.node-version`/`rust-toolchain.toml` 固定工具链。
- main/PR CI（真实 PostgreSQL 集成矩阵、前端测试、E2E、依赖审计、CodeQL）和发布容器多架构构建。
- 前端 Vitest/jsdom 测试与 Rust 外壳单元测试（握手、导航、配置、日志轮转）。
- 安全策略、贡献指南、专有许可证、CODEOWNERS、编辑器配置与 Dependabot 配置。
- Biome（固定版本）作为 lint/format 门禁，接入 `npm run verify` 与 CI；修复期间发现的 a11y、隐式 any、可选链和 React 依赖问题。
- 官方 actionlint v1.7.12 工作流静态检查（下载二进制按上游 SHA-256 校验）纳入 `npm run verify`；`validate:config` 交叉校验 env 模板、Compose、服务端运行变量与部署文档环境变量表。
- 迁移契约测试（外键、唯一索引、游标列、所有权转移表）与 PGlite 停服复制恢复往返测试。

### Changed

- 周期规则改用 `rrule-temporal` + `@js-temporal/polyfill`，按系列 IANA 时区计算并修复 DST。
- 检查关闭目标在单个事务内取消未完成任务、删除提醒、停用系列；重开不恢复系列，后续任务为独立任务。
- 提醒按稳定键对账，保留 ID、已读与稍后状态；无关字段修改不再重建提醒。
- PGlite 的 HTTP、后台任务与迁移共用 `pool.exclusive` 异步互斥租约；业务事务统一走 Drizzle。
- 桌面配置原子写入、损坏可恢复、日志轮转；NSIS 使用 WebView2 `downloadBootstrapper`。
- 升级 Hono、Zod、Better Auth、Vitest、Vite 等依赖；`npm audit` 全部与生产依赖均为 0 漏洞。

### Fixed

- 修复日历 GET 写放大/无界物化、独立任务重排竞态、导出缺成员/系列/提醒、审计丢失字段变化等问题。
- 修复跨时区浏览器创建定期任务时周规则误按服务器业务时区解释的问题：系列保存创建者浏览器 IANA 时区（缺省回退业务时区），并新增 UTC 浏览器 E2E。
- 修复前端 Auth 初始化永久 loading、401 并发刷新、退出失败假成功、GitHub 邀请回跳丢失、项目切换 404、viewer 可见写入口、移动端导航与对话框焦点等问题。
- 修复桌面 Cookie 过期后自动登录不恢复、启动失败显示原始 JSON、端口抢占等会话与启动问题。
- 修复首次安装失败后认证实例仍绑定已关闭连接池、导致用同一进程重试永久失败的问题；管理员引导支持同凭据幂等重试并补齐初始项目。
- 修复 `npm run db:migrate` 不读取安装向导保存的数据库选择、可能误迁移默认 PGlite 的问题。
- 修复工时登记与任务取消的并发竞态、归档项目仍持续生成重复任务、单条损坏重复系列拖垮整批物化，以及远期重复规则首个发生日不等于 `dtstart` 时被误拒的问题。
- 修复日历与周检查复用目标列表 500 条上限、最新检查加载整段历史的问题（内部查询不再截断，最新检查改用 `DISTINCT ON`）。
- 修复跨时区浏览器下周视图前后周错位、`/join` 接受邀请失败后永久停在加载页、旧会话 401 干扰新会话、退出失败停留在 loading，以及项目归档/转移后缓存未刷新和旧项目详情路由残留的问题。
- 修复工时活动摘要缺少分钟数、所有权转移接管待邀请成员后残留一次性令牌哈希的问题。
- 移除桌面目录冗余的 `set-version` 转发脚本，改为直接调用根脚本；校正桌面配置、日志轮转与升级说明及对应测试。
- 修复发布工作流：Windows 作业在根构建之后才同步标签版本，导致构建戳输入失效；Docker 构建阶段补齐根 `scripts/`，避免镜像构建找不到 `build-stamp`/清理/迁移复制脚本。
- 修复首次安装向导阶段 `/api/livez` 被 503 拦截的问题：存活探针在数据库与管理员配置完成前保持可用，`/api/readyz` 在就绪前返回 503。
- 修复发布镜像仍携带 Vitest/Vite：运行时安装改为 `npm ci --omit=dev --omit=optional`，避免 `better-auth` 的可选 peer 把测试工具作为 `devOptional` 装入生产镜像；容器元数据关闭自动 `latest` 标签，与发布文档的不可变标签约定一致。
- 修复容器 smoke 与发布文档示例：`/data` 的 tmpfs 需显式为非 root 进程可写（`mode=1777`）；用户所有的私有仓库不支持 GitHub artifact attestation，Windows provenance 步骤改为仅在公开仓库或显式启用 `ENABLE_ATTESTATIONS` 变量时执行，私有发布保留 SBOM 与 SHA-256。

### Known limitations

- 干净 Windows 安装/升级/卸载矩阵与 Linux 离线镜像 tar 仍需额外验证。
- 镜像基础镜像固定精确版本标签，尚未固定 registry digest。
- 未实现邮箱验证、找回密码、实时通知、评论编辑/删除与任务删除接口。
- 仅提供 Windows 桌面安装包；Linux 以 GHCR 多架构容器镜像交付。
- 全天任务的截止日期按客户端本地时间存为绝对时刻；不同时区成员查看或编辑同一全天任务时日期可能偏移，跨时区协作建议统一业务时区（重复系列已持久化创建者 IANA 时区并正确处理 DST）。

## [0.2.1] - 2026-12-28

- 修复 Node 22 下 Windows 扩展路径前缀导致桌面运行失败的问题。
- 发布 Windows 安装包（30.3 MiB）与便携包（48.7 MiB），完成安装、自动登录、隐藏退出、任务创建和卸载验证。

## [0.2.0] - 2026-12-27

- Tauri 2 桌面外壳替代 Electron；新增 Windows NSIS 安装包与便携包、离线自动登录。
- Node 22 下桌面启动存在路径兼容问题，该版本标记为预发布并说明原因。
