# 贡献指南

## 开发环境

- Node.js **22.24.0**（仓库根目录 `.node-version`），npm **11.20.0**（`packageManager`）。
- 默认使用内置 PGlite，不需要安装 PostgreSQL；外部 PostgreSQL 集成测试通过 `PDCA_TEST_DATABASE_URL` 启用。
- Windows 桌面构建还需要 Rust **1.101.0**（`rust-toolchain.toml`）、MSVC 生成工具、Windows SDK 和 WebView2。

```bash
npm ci
npm run dev
```

首次打开应用会进入受保护的安装向导；令牌在服务端启动日志中。开发模式下 `npm run dev` 会显式使用 `PDCA_INSECURE_DEV=1`，生产入口不会。

## 必跑检查

```bash
npm run verify          # 类型检查、版本一致性、Biome lint/format、服务端覆盖率、前端测试、构建、配置校验、源代码护栏
npm run test:e2e        # Playwright 浏览器流程
```

- Biome 配置在 [biome.json](biome.json)，只检查仓库源码（test 文件也包含），不格式化生成产物、文档或 CSS。编辑后运行 `npm run format`，再运行 `npm run verify`。工作流另由 `npm run lint:workflows` 调用官方 actionlint v1.7.12（下载后按官方 SHA-256 校验）静态检查。
- `npm run test` 覆盖各 workspace 的单元/组件/集成测试；默认 PGlite，设置 `PDCA_TEST_DATABASE_URL` 时集成测试改连真实 PostgreSQL。
- 真实 PostgreSQL 备份恢复往返：准备一个可丢弃的测试库，设置 `PDCA_TEST_DATABASE_URL` 后运行 `npm run test:backup-restore`。没有 Docker 时可用 `PDCA_PG_BIN` 指向与目标服务器版本匹配的 `pg_dump`/`pg_restore` 目录；CI 通过 `PDCA_PG_CONTAINER` 在 `postgres:17.12-alpine` 服务容器内执行。
- 修改数据库 schema 时添加连续编号的迁移，同步 Drizzle 声明，并在 PGlite 与外部 PostgreSQL 上验证。
- 修改认证、项目隔离、检查状态机、周期任务、提醒或所有权转移时，必须补测试并重新运行相关集成测试。
- 桌面外壳修改后在 `desktop/src-tauri` 下运行固定工具链的 `cargo test`，并执行 `desktop/scripts/smoke-runtime.mjs`；涉及窗口行为时再跑真实 WebView 验证。
- 发布相关改动需通过 `npm run validate:config`，不要修改已发布标签或资产。

## 约定

- 业务事实只有一个来源；不为旧接口、旧表或旧数据添加兼容层（v2 明确拒绝 v1 数据）。
- 项目内读写必须带 `projectId` 并在服务层校验成员角色；前端隐藏入口不能替代服务端检查。
- 平台管理员只能由安装/桌面引导流程产生。禁止恢复“首个注册用户自动成为管理员”。
- 写用例在同一事务内完成业务写入与 Activity；PGlite 访问统一经过 `pool.exclusive`，业务代码不手写裸 `BEGIN/COMMIT`。
- 优先复用成熟库（Drizzle、Better Auth、Hono、rrule-temporal、Radix、Pino 等），不自造日期递推、认证或对话框基础设施。
- 服务端/共享源码文件保持在 400 行以内，重复代码门槛由 `npm run guard` 检查。
- 依赖使用精确版本；更新锁文件后运行 `npm run verify` 与 `npm audit`。可通过 Dependabot 提议更新。
- 提交信息使用祈使式摘要（如 `fix(calendar): ...`），一个提交保持一个主题；不要提交 `.npm/`、备份、真实密钥或数据目录。
- 安全问题请按 [SECURITY.md](SECURITY.md) 私密报告，不要先开公开 Issue。
- 许可证见 [LICENSE](LICENSE)（当前为专有、保留所有权利）；外部贡献在所有者书面接受其许可条款前不视为已授权并入。

## 提交 PR 前

- [ ] `npm run verify` 与 `npm run test:e2e` 通过
- [ ] 新行为有测试、错误路径失败关闭、无未登记的兼容层
- [ ] 涉及配置/运维的改动同步 `.env.example`、`deploy/docker.env.example` 与文档
- [ ] 没有提交密钥、备份、缓存或本地数据
