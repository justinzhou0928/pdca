# 变更日志

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本遵循语义化版本。

## [0.3.0] - 2026-12-28（待签名后发布）

本版本是工业级审计整改版本，未改变产品需求边界。发布前必须配置 Windows 代码签名凭据并在受保护的 `release` 环境运行发布工作流；未签名时不会生成正式安装包。

### Security

- 安装向导与数据库选择接口要求一次性 `X-Setup-Token`；管理员只能由受保护的安装或桌面引导流程创建，普通注册不再自动提权。
- 启动时对缺失、模板化或低熵的 `BETTER_AUTH_SECRET` 失败关闭；仅显式 `PDCA_INSECURE_DEV=1` 的开发环境使用开发密钥。
- 支持 `PDCA_ALLOW_REGISTRATION=false` 关闭自助注册；桌面版始终拒绝公开注册。
- 统一 Hono body limit、Origin/CSRF 校验与基于 socket/受信代理 CIDR 的客户端 IP 规范化；移除对客户端转发头的盲信。
- 桌面启动改为 `PORT=0` + 握手文件 + 健康挑战 HMAC 证明；bootstrap 令牌只通过请求头交换，不进入 URL。
- 所有权转移改为管理员发起的一次性令牌，由目标账号确认后生效；删除旧的无确认转移接口。
- 发布工作流强制代码签名、SPDX SBOM、SHA-256 与 OIDC build provenance；GitHub Actions 固定提交 SHA。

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

### Known limitations

- 未配置受信任的 Windows 代码签名证书前无法发布正式签名安装包；干净 Windows 安装/升级/卸载矩阵与 Linux 离线镜像 tar 仍需发布凭据和额外验证。
- 镜像基础镜像固定精确版本标签，尚未固定 registry digest。
- 未实现邮箱验证、找回密码、实时通知、评论编辑/删除与任务删除接口。
- 仅提供 Windows 桌面安装包；Linux 以 GHCR 多架构容器镜像交付。

## [0.2.1] - 2026-12-28

- 修复 Node 22 下 Windows 扩展路径前缀导致桌面运行失败的问题。
- 发布未签名的 Windows 安装包（30.3 MiB）与便携包（48.7 MiB），完成安装、自动登录、隐藏退出、任务创建和卸载验证。

## [0.2.0] - 2026-12-27

- Tauri 2 桌面外壳替代 Electron；新增 Windows NSIS 安装包与便携包、离线自动登录。
- Node 22 下桌面启动存在路径兼容问题，该版本标记为预发布并说明原因。
