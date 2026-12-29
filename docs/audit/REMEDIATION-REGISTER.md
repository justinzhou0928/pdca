# PDCA 工业级整改登记表

本表记录 2026-12 工业级审计中确认的不合格项、二次复核结论、处理决定和验证证据。  
整改原则：失败默认关闭；删除不必要的兼容层；优先使用成熟库和标准；业务事实只有一个来源；测试必须验证真实数据库与生产构建，而不是只验证局部辅助函数。

参考基线：

- [OWASP ASVS 5.0.0](https://asvs.dev/v5.0.0/)：身份、会话、输入验证、访问控制和供应链安全验证项。
- [NIST SP 800-218 SSDF](https://csrc.nist.gov/projects/ssdf)：安全开发流程、代码审查、构建与发布完整性。
- [SLSA Specification](https://slsa.dev/spec/v1.2/)：构建来源、可复现构建与产物签名。
- [OpenTelemetry Semantic Conventions](https://opentelemetry.io/docs/specs/semconv/)：日志、指标和 HTTP span 命名。
- [GitHub Actions SHA 固定建议](https://blog.github.com/changelog/2025-08-15-github-actions-policy-now-supports-blocking-and-sha-pinning-actions/)：第三方 Action 使用完整 commit SHA。

状态标记：`[ ]` 待处理；`[x]` 已验证关闭；`[~]` 架构决策/外部条件阻塞，按记录处理，不伪装成已修复。

## 整改结果总览（2026-12-28）

> `[x]` 表示该项的验收条件已有测试、校验或运行证据；`[~]` 表示主要实现已落地，但仍存在明确剩余或外部条件，不计为完全关闭。逐项原始问题与验收标准保持在下文，不删除任何一条。

| 编号 | 状态 | 关闭证据 / 明确剩余 |
|---|---|---|
| SEC-01 | x | 安装/测试/应用接口要求 `X-Setup-Token`，互斥标志在首个 await 前置位；`setup-app.test.ts`、E2E 安装流程通过。 |
| SEC-02 | x | 删除自动提权；管理员仅由受保护安装/桌面引导创建。新增 `PDCA_ALLOW_REGISTRATION=false` 关闭公开注册（配置测试、桌面 sign-up 403 集成测试、E2E 管理员创建）。 |
| SEC-03 | x | `config.ts` 失败关闭：缺失/模板/低熵密钥、非本机 HTTP URL、非法时区等启动失败；`config.test.ts` 6 条通过；显式开发开关仅 dev/test。 |
| SEC-04 | x | `client-ip.test.ts` 覆盖受信代理 CIDR 与最右可信跳；不信任客户端自行提供的 XFF。 |
| SEC-05 | x | `app.ts` 全局 body limit 与认证/setup 64KiB 上限、JSON 类型声明；服务端测试与 E2E 通过。 |
| SEC-06 | x | Hono CSRF/Origin 校验统一挂载；跨来源写请求被拒绝；桌面与 SPA 正常（E2E、真实 WebView 验证）。 |
| ARCH-01 | x | 828 个 `.npm/_cacache` 已 `git rm --cached`（本次提交保留删除），`.gitignore` 忽略 `.npm/`；`git ls-files .npm` 为空。 |
| OPS-01 | x | 备份移到仓库外 `/var/backups/pdca/`，`umask 077`/600，文档加入 SHA-256 校验、加密与保留策略；仓库忽略 `backups/` 与 `*.sql`。 |
| ENG-01 | x | `ci.yml` 覆盖 main/PR 的类型、Biome lint/format、覆盖率、前端测试、真实 PostgreSQL、E2E、审计与备份恢复；`release.yml` 复用 test 作业。实际运行曾暴露并修复 3 个测试/环境问题（外部 PostgreSQL 串行断言、未处理回滚拒绝、CI 浏览器 UTC 与业务时区错位）；2026-12-29 run 52412930602（`b930403`）全部作业成功（CodeQL 按配置跳过）。 |
| DATA-01 | x | 系列持久化 IANA 时区（创建者浏览器时区，缺省回退业务时区；服务端校验），`rrule-temporal` + `@js-temporal/polyfill` 计算；DST/非本地时区测试与 UTC 浏览器 E2E 通过。 |
| DATA-02 | x | `GET /api/calendar` 只读；后台调度器 5 分钟、30 天回补/90 天预生成、批量 100；`materialized_until` 防复活；集成测试通过。 |
| DATA-03 | x | PGlite HTTP/后台/迁移共用 `pool.exclusive`；业务事务统一 Drizzle；服务代码裸 `BEGIN/COMMIT` 已移除，相关测试通过。 |
| DATA-04 | x | 关闭目标在同一事务内取消未完成任务、删除提醒、停用系列；后续任务为独立任务；重开不恢复系列；集成测试通过。 |
| DATA-05 | x | 提醒按稳定键对账，保留 ID/已读/稍后；集成测试通过。 |
| DATA-06 | x | 检查提交要求 `clientRequestId`，唯一约束+事务内重放；重复请求只产生一条检查/Activity/后续任务；集成测试通过。 |
| DATA-07 | x | 导出含 `schemaVersion`、成员、系列、提醒；不导出邀请令牌哈希；`export.integration.test.ts` 通过。 |
| DATA-08 | x | 目标锁 + 组级 advisory lock 串行创建/重排；重排集成测试通过。 |
| DATA-09 | x | 更新任务同时记录状态与字段变化；Activity 契约测试通过（FE-15 归并于此）。 |
| DATA-10 | x | 已给检查历史(200)、活动/评论(各500)、到期提醒(500)、目标(500)、管理员用户/项目(各1000)与审计(100)加硬上限；新增 `read-limits.integration.test.ts` 验证时间线/评论/检查/目标超限时返回受控上限且保留最新数据。采用硬上限而非分页游标，超限历史不提供翻页。 |
| DATA-11 | x | `0002_integrity_remediation.sql` 修正活动 objective 外键、提醒唯一索引等；新增 `migration-contract.integration.test.ts` 在 fresh DB 校验外键/唯一索引/游标列与所有权转移表，已通过。 |
| DESK-01 | x | 移除 `/login` 判断，由受保护 POST bootstrap 与守卫脚本处理 401 恢复；真实 WebView 清 Cookie 后自动恢复通过。 |
| DESK-02 | x | 启动失败显示中文覆盖提示（DOM 构建、无原始 JSON）；Rust 导航/握手单元测试与真实窗口验证。 |
| DESK-03 | x | `PORT=0` + 握手文件 + 健康 challenge 的 HMAC-SHA256 proof；验证了错误 token 404、挑战不匹配拒绝；Rust 24 个测试通过。 |
| DESK-04 | x | `desktop/runtime-lock.json` + `npm ci --omit=dev`；`.build-stamp.json` 校验源码/锁/dist 哈希；Node 22.24.0 精确版本并记录 SHA-256；运行时冒烟与 Tauri release 构建通过。 |
| DESK-05 | x | 配置临时文件+rename 原子写、损坏无 DB 时保留 `.corrupt-*` 后重生、有 DB 拒绝覆盖；Rust 配置测试通过。 |
| DESK-06 | x | `desktop.log` 与 `server.log` 均按 5 MiB 轮转保留 3 份；新增 Rust 原始日志轮转测试，24 个 Rust 测试通过。 |
| DESK-07 | x | 同源精确解析、拒绝 userinfo/其他 host/port/scheme；严格 CSP；bootstrap token 仅经请求头交换、不进入 URL；真实 WebView 验证 `bootstrapTokenInUrl:false`。 |
| DESK-08 | x | 所有者决定不启用 Windows 代码签名；发布工作流已移除签名门禁。WebView2 引导安装（downloadBootstrapper）与 SBOM/provenance 已配置；干净 Windows 安装/升级/卸载矩阵由 ENG-07 跟踪。 |
| FE-01 | x | Auth 状态机 loading/authenticated/anonymous/error，单飞刷新/generation/Abort；Vitest 组件测试通过。 |
| FE-02 | x | 退出登录检查服务端响应，失败保留会话并提示；前端测试通过。 |
| FE-03 | x | GitHub 回跳保留同源 pathname+search；`/join`、`/transfer`、`/admin` 不再被项目守卫隐藏；前端测试与 E2E 通过。 |
| FE-04 | x | 项目切换走安全路由并只清项目作用域缓存；前端测试通过。 |
| FE-05 | x | 统一缓存失效包含 work-items；前端/E2E 检查流程通过。 |
| FE-06 | x | viewer 全部写入口用共享 `can()` 门控；前端测试通过。 |
| FE-07 | x | 移动端 Radix 抽屉导航/底部导航、aria-label；E2E 与组件测试通过。 |
| FE-08 | x | Modal/Drawer/菜单改用 Radix Dialog/DropdownMenu；焦点陷阱、Escape、返回焦点，对话框打开时禁用 `/`；前端测试通过。 |
| FE-09 | x | 登录网络错误与 GitHub busy finally 复位；前端测试通过。 |
| FE-10 | x | 指标留空校验，不再静默保存 0；前端测试通过。 |
| FE-11 | x | 评论提交期间的输入保留/保护；前端测试通过。 |
| FE-12 | x | 项目身份单一来源、localStorage 持久化、请求显式 projectId、权限统一 `can()`；前端测试与 typecheck 通过。 |
| FE-13 | x | AdminPage 仅当前 tab 启用查询；前端测试通过。 |
| FE-14 | x | web Vitest + jsdom/Testing Library 14 个测试文件全部通过，并纳入 `npm run verify`；E2E 关键路径通过。 |
| FE-15 | x | 归并入 DATA-09，不重复修复。 |
| ENG-02 | x | 服务端全量覆盖率阈值与 PGlite 集成测试通过；GitHub Actions 的真实 PostgreSQL 17.12 矩阵在 run 52412930602 通过（22 个测试文件通过、1 个 PGlite 专属跳过，71 条通过/1 条跳过）；本地用真实 PostgreSQL 17.6 同样通过，并修复了桌面引导测试跨文件残留管理员的状态依赖与 CI 浏览器时区问题。 |
| ENG-03 | ~ | Node 22.24.0、Rust 1.101.0、npm 11.20.0、精确依赖版本与锁文件已固定；镜像使用精确 tag。剩余：基础镜像未固定 registry digest。 |
| ENG-04 | x | 单一版本源 0.3.0；`set-version` 同步 11 个来源（含 README 版本徽章），`validate:version` 通过并纳入 verify。 |
| ENG-05 | x | Actions 全部固定 40 位 SHA（validate:config 通过）；发布包含 SPDX SBOM、SHA-256、容器 buildx provenance/cosign 签名；所有者决定 Windows 构建不启用代码签名，签名门禁已移除。`v0.3.0` 已实际发布成功（run 52438744223）；用户所有的私有仓库不支持 artifact attestation，Windows provenance 步骤按条件跳过。 |
| ENG-06 | ~ | 发布使用 `environment: release`，文档给出不可变 tag、回滚 runbook；剩余：GitHub 环境 required reviewers 配置与真实回滚演练需仓库管理员完成。 |
| ENG-07 | ~ | CI 运行 build 后 E2E；发布工作流含容器启动/健康/安装/管理员/readyz smoke。剩余：Windows 安装包在全新机器上的静默安装/升级/卸载 smoke 未自动化。 |
| ENG-08 | x | 发布工作流覆盖 linux/amd64+linux/arm64 不可变 digest、SBOM/provenance、cosign 签名与容器 smoke；[发布文档](../RELEASE.md) 新增平台支持矩阵，按验收允许的“明确声明仅容器交付”将离线 OCI tar 与 Linux 原生归档列为明确非范围（可从源码/标准 `docker save` 获得离线形态）。 |
| ENG-09 | x | Pino 结构化日志、requestId、Prometheus 指标、`/api/livez`、`/api/readyz`、`/metrics` 保护；`observability.integration.test.ts` 通过。 |
| ENG-10 | ~ | 已加 Biome 2.6.12 lint/format 并纳入 `npm run verify` 与 CI（0 诊断）；官方 actionlint v1.7.12（按上游 SHA-256 校验）覆盖工作流并纳入 verify；npm audit、Dependabot、Action SHA、配置校验、CodeQL 作业已加。剩余：仓库未启用 code scanning/GHAS，CodeQL 作业按 `ENABLE_CODEQL=true` 显式跳过；启用后复跑确认。 |
| ENG-11 | x | 新增 LICENSE（默认专有/保留权利）、SECURITY、CONTRIBUTING、CHANGELOG、CODEOWNERS、.editorconfig、PR 模板；纳入文档索引。 |
| ENG-12 | x | Compose 只读根文件系统、tmpfs、cap_drop、no-new-privileges、资源与日志限制；发布工作流以加固参数运行容器 smoke（未在本机运行，本地无 Docker）。 |
| ENG-13 | x | 环境变量以 `docs/DEPLOY.md` 的表格为权威；`validate:config` 新增校验：两份 env 模板不得有未登记或重复变量、Compose 环境键与 `${VAR}` 引用必须已登记、服务端源码的 `process.env`/`env.*` 运行变量必须已登记（桌面/测试内部变量有显式白名单）。当前覆盖 23 个变量。 |
| ENG-14 | x | `npm audit` 全部与生产依赖均为 0 漏洞；生产运行时禁止测试/构建/前端依赖，容器 smoke 检查 vitest 未进入镜像。 |
| ENG-15 | x | 新增 PGlite 停服复制恢复往返、迁移契约测试与 `scripts/pg-backup-restore-check.mjs`；CI 的 `verify` 作业在 `postgres:17.12-alpine` 服务容器内执行 `pg_dump` → 临时库 `pg_restore` → 标记行/`app.projects`/迁移记录计数比对并清理。本地用 PostgreSQL 17.6 实跑往返通过，并在真实 PostgreSQL 上跑完服务端集成矩阵（见验证记录）。 |
| ENG-16 | x | 同 DESK-04：runtime lock、build stamp、Node 精确版本与哈希校验，旧 dist 检测失败。 |
| ENG-17 | x | 同 ENG-09/DESK-06：结构化日志、指标与两类桌面日志轮转均已落地并测试。 |
| ENG-18 | x | 同 ENG-08：多架构 GHCR 镜像已纳入发布设计；Linux 原生/离线归档为明确声明的非交付范围，不再作为未完成缺陷。 |

## P0 — 暴露到网络前必须关闭

- [x] **SEC-01 未认证安装向导、SSRF 与并发初始化**（复审：成立）。`setup-app.ts` 的 `/test`、`/apply` 无令牌；`sameOriginOnly` 在缺少 Origin 时放行；`applying` 在读取 body 前检查，慢请求可并行进入。处理：setup 写接口统一要求一次性启动令牌；删除基于客户端 Host/X-Forwarded-Host 的伪边界；令牌失败限速；互斥标志在第一个 await 前置位；`/test` 与 `/apply` 共用鉴权和出站限制；初始化在持久化迁移锁内完成。验收：无令牌 401、错误令牌拒绝、并发只允许一个请求进入、安装后接口不再存在。
- [x] **SEC-02 首个注册者自动成为平台管理员**（复审：成立）。`initializeNewUser` 在无管理员时把任意新用户升为 admin；公开注册与桌面首启均存在抢注窗口。处理：删除自动提权；新建管理员只能由带安装/桌面启动令牌的服务端引导流程创建；桌面禁止公开注册；远程部署支持 `PDCA_ALLOW_REGISTRATION=false` 关闭自助注册。验收：并发注册两个用户不会产生 admin；只有管理员引导能产生首位 admin；桌面公共 sign-up 被拒绝。
- [x] **SEC-03 安全配置失败开放、弱密钥和限流依赖 NODE_ENV**（复审：部分成立，部署条件成立）。`index.ts` 仅在 NODE_ENV 精确等于 production 时校验密钥；`auth.ts` 未显式开启限流；模板密钥长度足够可误用。处理：集中式 env schema；默认要求高熵密钥；仅显式 `PDCA_INSECURE_DEV=1` 允许开发密钥；显式开启 Better Auth 限流；拒绝模板/低熵值；受信任来源和 URL 校验启动失败。验收：缺少、模板或低熵密钥启动失败；测试/开发显式开关；认证限流测试可复现。
- [x] **SEC-04 转发头可绕过认证限流**（复审：成立，直接暴露或代理未覆盖时）。Better Auth 只按配置解析 XFF，不验证 socket 对端。处理：服务端入口按 socket 来源和受信代理 CIDR 归一化客户端 IP，覆盖写入唯一 XFF；移除应用层对客户端 X-Real-IP/XFF 的盲信；直接暴露使用真实 socket IP；文档明确代理要求。验收：伪造 XFF 不改变限流桶；仅在可信代理后按最右可信跳处理。
- [x] **SEC-05 缺少请求体上限**（复审：成立）。处理：全局使用 Hono 成熟 body limit；认证/setup 使用更小阈值；声明 JSON 类型；超限 413。验收：Content-Length 与实际流式超限均被拒绝，合法请求正常。
- [x] **SEC-06 自定义 API 缺少统一 Origin/CSRF 防护**（复审：成立，同站子域条件成立）。处理：所有非安全方法统一 Origin 校验；浏览器写请求要求同源；使用 Hono 内置 CSRF/Origin 能力或统一中间件；无 CORS 跨源能力；文档说明非浏览器 API 的认证方式。验收：跨源/同站子域表单写请求 403；桌面和 SPA 正常。
- [x] **ARCH-01 Git 跟踪 828 个 `.npm/_cacache` 文件**（二次盘点新发现，成立）。处理：停止跟踪并忽略 `.npm/`、缓存、备份和临时状态；仓库只保留源码/受控配置。验收：`git ls-files .npm` 为空；干净 clone 体积和文件数正常。
- [x] **OPS-01 备份落入仓库目录和未忽略 `.sql`**（复审：成立）。处理：文档备份目录移出仓库，目录 700/文件 600；`.gitignore` 增加 `backups/`、根 `*.sql`；备份脚本生成校验和并标注加密/保留策略。验收：按文档命令不在工作区生成可误提交文件；忽略规则测试。
- [x] **ENG-01 main/PR 没有 CI，tag 是首次验证**（复审：成立）。处理：增加 main/PR CI；测试、类型、构建、护栏、E2E 是必须项；发布工作流复用同一门禁。验收：PR/main 运行并阻止失败提交；发布前必过。

## P1 — 正确性、身份与发布可信度

- [x] **DATA-01 RRULE 时区/DST**（复审：成立，已实测）。`ruleOf` 把真实 UTC 时刻直接传给带 tzid 的规则，且时区取进程 TZ。处理：以持久化时区把绝对时刻转成本地钟面时间再构造规则；输出再转回真实时刻；禁止使用进程 TZ 作为业务时区；补 DST 与非本地 TZ 测试。验收：跨春季/秋季 DST 保持本地墙钟。
- [x] **DATA-02 日历 GET 无界物化**（复审：成立）。处理：读取路径只读；把周期实例生成改为有界、加锁、批量的维护任务；回补限制为最近 30 天、未来 90 天；不再按任意查询窗口补数年；viewer 不触发写。验收：请求 1970/2030 窗口不产生实例；重复调用无写放大；后台生成幂等。
- [x] **DATA-03 PGlite 共享连接事务交织**（复审：成立，但当前主 HTTP 路径整请求串行掩盖）。处理：统一事务入口；PGlite 所有事务/租约经过同一互斥锁；移除服务代码裸 BEGIN/COMMIT；后台任务与请求共用事务保护。验收：内存 PGlite 下并发裸事务与 ORM 事务不再互相回滚；HTTP 与后台任务并发测试。
- [x] **DATA-04 关闭目标状态机不闭合**（复审：成立）。处理：明确关闭语义并在一处实现：关闭时停用系列、取消所有未完成 todo/doing、删除待提醒；所有目标下写操作锁目标并检查状态；工时同样保护；重开不自动恢复系列；后续任务策略在 API 中明确。验收：关闭后无新实例、无提醒、无未完成任务，外部 PG 并发修改被拒绝；重开语义测试。
- [x] **DATA-05 任务更新重建提醒导致已读/稍后/ID 丢失**（复审：成立）。处理：仅在时间/负责人/状态相关字段实际变化时对账；按稳定键更新原提醒，保留 ID 与已读；时间变化才重置；移除偏移才删除；完成/取消删除。验收：改状态、改标题不改变提醒；snooze 在无关更新后保留；提醒 ID 稳定。
- [x] **DATA-06 检查提交无幂等键、后续任务可重复**（复审：成立）。处理：检查提交要求 `clientRequestId`；数据库唯一约束；冲突返回首次结果；Activity/后续任务同事务；前端每次提交生成新 ID，重试复用。验收：重复请求只产生一条检查、一条 Activity、一个后续任务。
- [x] **DATA-07 导出不完整**（复审：成立）。处理：按项目表清单导出 recurring series、reminders、members、成员角色；加 schemaVersion；明确不导出邀请 token 等凭据；补恢复/完整性测试。验收：导出后系列、提醒、成员可恢复；无悬空外键。
- [x] **DATA-08 独立任务重排竞态与无唯一约束**（复审：成立）。处理：同组变更统一组级锁（目标锁/事务级 advisory lock）；重排和创建/移动在同一锁协议下；必要时增加组内 position 唯一约束及迁移去重。验收：外部 PostgreSQL 并发重排最终顺序是某一次请求的完整结果；无重复 position。
- [x] **DATA-09 状态与其他字段同改时审计丢失**（复审：成立）。处理：Activity 记录 changedFields 或同时写状态与字段事件；旧值/新值完整。验收：同 PATCH 改状态和到期时间可同时追溯。
- [x] **DATA-10 读取路径无上限/N+1/全量内存**（复审：成立，长期数据下）。处理：为 Activity、检查、提醒、管理员列表加分页/硬上限；最新检查用窗口/DISTINCT ON；相关计数改聚合；日历实例批量写入；前端按分页加载或默认上限。验收：大历史下响应受控；查询形状测试。
- [x] **DATA-11 Drizzle schema 与 SQL 迁移漂移**（复审：成立）。处理：以迁移为物理事实源，统一外键/CHECK/索引声明或建立可执行契约；新增迁移修正活动 objective 外键定义差异并记录。验收：schema/迁移契约测试与 fresh DB 测试。
- [x] **DESK-01 Cookie 过期自动登录恢复永不触发**（复审：成立，Tauri WebView 实测）。处理：去掉 `/login` 路径判断；由受保护桌面 bootstrap 流程处理初始登录和 401 恢复；失败显示可重试的原生/本地错误页。验收：真实 WebView 清 Cookie 后自动恢复，WebView 测试覆盖。
- [x] **DESK-02 桌面 bootstrap 失败只显示原始 JSON**（复审：成立）。处理：窗口 bootstrap 校验失败时显示明确中文诊断、日志路径、重试和退出；健康检查之外校验 bootstrap 可用性。验收：模拟 502/无网络不泄漏原始 JSON 到界面。
- [x] **DESK-03 端口 TOCTOU 与健康检查只认任意 200**（复审：成立）。处理：Node 监听端口 0，把实际端口通过受保护的启动握手交给 Tauri；健康响应加入启动 nonce/HMAC，Tauri 校验来源；不再先抢空闲端口。验收：抢占任意 127.0.0.1 响应不能欺骗启动；多实例并发安全。
- [x] **DESK-04 运行时打包不可复现并可能带入旧 dist**（复审：成立）。处理：runtime 使用独立 lockfile + `npm ci --omit=dev`；构建前强制构建 shared/server/web 并校验输入哈希；固定 Node 精确版本；不复制任意构建机 Node 等价的未校验二进制（至少校验来源/版本/哈希）。验收：同输入双次构建依赖清单一致；旧 dist 检测失败。
- [x] **DESK-05 桌面配置非原子，首次损坏无法恢复**（复审：成立）。处理：临时文件+fsync+rename；有 DB 数据时拒绝覆盖；无 DB 数据时将损坏文件保留 `.corrupt` 后重新生成；配置写入权限最小化。验收：截断配置且无数据可自动恢复，有数据不会丢密钥。
- [x] **DESK-06 桌面日志无限增长**（复审：成立）。处理：按大小轮转、保留份数、写入失败可见；日志脱敏。验收：轮转测试。
- [x] **DESK-07 Tauri 导航前缀、CSP、启动令牌暴露**（复审：成立）。处理：解析 URL 后精确比较 scheme/host/port；阻止 userinfo 和非本地 origin；配置 CSP；bootstrap token 不进入查询串/历史，使用头部交换并限制在本地受信页面；服务端/WebView 设置严格 CSP。验收：恶意 userinfo 导航被拒绝；令牌不在 URL/日志；WebView 正常登录恢复。
- [x] **DESK-08 未签名/WebView2 skip/升级回滚假设未验证**（复审：成立，已知限制）。处理：安装器改用 WebView2 引导安装；升级/卸载/数据保留 smoke 纳入流程；文档说明支持矩阵。处置更新：所有者决定不启用 Windows 代码签名，发布工作流已移除签名门禁；干净环境安装/升级/卸载验证由 ENG-07 跟踪。
- [x] **FE-01 Auth 初始化失败永久 loading、401 并发竞态**（复审：成立）。处理：明确 loading/anonymous/error 状态；getSession 传输/5xx 错误显示重试；401 只触发受控 refresh，单飞、generation/Abort，过期响应不覆盖新状态。验收：断网/500 可重试；多 401 只刷新一次；旧响应不覆盖登录。
- [x] **FE-02 退出登录忽略服务端失败**（复审：成立）。处理：检查 sign-out 响应；失败保留会话并提示，成功才清缓存。验收：mock 500 不显示假退出。
- [x] **FE-03 GitHub 邀请回跳丢失 `/join?token`、无活跃项目时 `/join`/`/admin` 不渲染**（复审：成立）。处理：登录 callbackURL 使用受校验的同源站内地址；项目无关路由移出当前项目守卫；无项目时仍可进管理/邀请。验收：GitHub 回跳和归档所有项目场景覆盖。
- [x] **FE-04 项目切换导致旧目标 404、清空过多缓存**（复审：成立）。处理：切换到项目后导航到项目无关安全路由；仅清除项目作用域缓存，保留 admin/projects。验收：在目标详情切换不出现 404；全局缓存不丢失。
- [x] **FE-05 任务/检查后续任务遗漏 work-items 缓存失效**（复审：成立）。处理：统一 `invalidateProjectViews`；状态改动、检查、重排都失效相应查询。验收：任务页新状态/新后续任务立即可见。
- [x] **FE-06 viewer 可见写入口**（复审：成立）。处理：所有创建/编辑、状态、评论、工时按钮用共享 `can()` 门控；只读态组件；服务端仍兜底。验收：viewer 无写入口，直接 API 仍 403。
- [x] **FE-07 ≤720px 导航消失、图标无标签**（复审：成立）。处理：增加移动端抽屉/底部导航，修正响应式旧类名；图标按钮具备 `aria-label`；焦点管理。验收：375/720/900 宽度可完成导航与切项目；可访问性快照。
- [x] **FE-08 Modal/Drawer 无焦点陷阱和初始焦点、`/` 快捷键穿透、菜单键盘不完整**（复审：成立）。处理：采用成熟无障碍 Dialog 基础（如 Radix Dialog）或等价实现，统一焦点陷阱、初始焦点、返回焦点、aria-labelledby；弹窗打开时禁用全局 `/`；菜单使用可用键盘交互。验收：键盘/读屏流程测试。
- [x] **FE-09 登录网络错误无提示、GitHub busy 不复位**（复审：成立）。处理：所有登录路径 try/catch/finally；传输错误与认证错误区分；busy 出口复位。验收：断网/GitHub reject 后可再次操作并看到错误。
- [x] **FE-10 指标空白静默保存 0**（复审：成立）。处理：原始字符串非空校验；数值解析不把空串转 0；方向/有限性验证。验收：留空报错不提交。
- [x] **FE-11 评论提交期间新输入被清空**（复审：成立）。处理：提交变量化；仅当当前内容等于已提交内容才清空，或提交中禁用。验收：慢请求期间输入保留。
- [x] **FE-12 项目身份四份状态、render 期写全局、权限判断绕过 can**（复审：成立）。处理：项目身份单一来源；移除 render 期副作用；请求显式传项目上下文；权限统一走 `can()`。验收：无 render 写全局；切项/并发请求键和头一致。
- [x] **FE-13 AdminPage 进页并发所有 tab 查询**（复审：成立）。处理：按活动 tab 启用查询或统一聚合接口；避免无关查询。验收：只请求当前 tab 数据。
- [x] **FE-14 缺少前端单元/组件测试**（复审：成立）。处理：建立 web Vitest + jsdom/Testing Library；覆盖 auth 状态、登录错误、权限入口、邀请回跳、缓存失效、空白指标、评论竞态；E2E 覆盖关键路径。验收：`npm test` 包含 web 单元测试，CI 必过。
- [x] **FE-15 同任务 PATCH 审计只记录状态** — 归入 DATA-09，不重复修。

## P1/P2 — 工程体系、发布与供应链

- [x] **ENG-02 覆盖率门禁只含 2 个文件、无 DB 集成测试**（复审：成立）。处理：对全部服务端源码设真实覆盖率门槛；建立 PGlite 与外部 PostgreSQL 集成测试矩阵；覆盖安装、迁移、权限、跨项目、会话、并发、事务、检查幂等；E2E 每用例隔离数据。验收：本地 PGlite 全绿、CI PostgreSQL service 通过、覆盖率达到门槛。
- [~] **ENG-03 工具链/依赖来源未锁定**（复审：成立）。处理：固定 Node（`.node-version`/CI 精确版本）、锁定 Rust toolchain、Compose 基础镜像固定版本/摘要；锁文件规范化到官方 npm registry；依赖 security audit。验收：干净环境按锁定版本构建；CI 不使用浮动 stable/22。 
- [x] **ENG-04 版本号漂移、无单一来源**（复审：成立）。处理：根版本作为唯一来源；同步所有 workspace、desktop、Cargo.lock、产物与文档；CI 校验版本一致；`set-version` 统一。验收：CI 校验通过，发布标签与清单一致。
- [x] **ENG-05 无签名/SBOM/来源证明，Actions 未按 SHA 固定**（复审：成立）。处理：Actions 固定 commit SHA；增加 SBOM、校验和、OIDC provenance/attestation；容器镜像 digest 与 cosign 签名。处置更新：所有者决定 Windows 构建不启用代码签名，发布工作流已移除签名门禁。
- [~] **ENG-06 无发布审批/晋升/回滚闭环、坏版本可移动 latest**（复审：成立）。处理：受保护 environment；构建不可变；tag/latest 仅从已验证产物晋升；禁止重跑覆盖已发布资产；回滚 runbook 和数据库前向兼容原则；失败发布标记/撤回。验收：存在人工审批门和可执行回滚步骤；文档与 workflow 一致。
- [~] **ENG-07 CI 只构建不运行最终 Docker/安装包**（复审：成立）。处理：CI 构建生产 dist 后运行 E2E；容器构建后启动、健康、非 root、重启持久化 smoke；Windows 安装包/便携包在干净环境静默安装、启动、卸载 smoke；并生成报告。验收：CI 作业包含运行验证而不是只 build/push。
- [x] **ENG-08 缺少 Linux 原生/离线/ARM 产物**（复审：成立，发布覆盖缺口）。处理：发布 OCI 多架构 amd64/arm64 digest 与离线镜像 tar；至少明确支持矩阵；按能力增加 Linux 服务归档。验收：Linux 用户不依赖未知手机构建的镜像；Release 有校验产物或明确声明仅容器交付。 
- [x] **ENG-09 可观测性不足（无结构日志/指标、健康混用、桌面日志无限）**（复审：成立）。处理：服务端结构化 JSON 日志、请求 ID、延迟/状态/错误指标；`/livez` 与 `/readyz` 分离；连接池/队列/迁移就绪信息；可选 OpenTelemetry；桌面日志轮转。使用 Pino 等成熟库，不自造日志框架。验收：正常/失败请求均有可解析日志；指标可抓取；DB down readiness 失败而 liveness 不误杀。
- [~] **ENG-10 缺 lint/format/SAST/SCA/依赖更新机器人**（复审：成立）。处理：引入成熟 ESLint/Prettier 或 Biome、npm audit/OSV、CodeQL、actionlint、依赖更新（Dependabot/Renovate）；配置最小噪声并阻止高危。验收：CI 有 lint/SCA/SAST 作业；现有代码基线通过。
- [x] **ENG-11 缺 LICENSE/CHANGELOG/CONTRIBUTING/SECURITY/CODEOWNERS/.editorconfig 等治理文件**（复审：成立）。处理：补充适用许可证/安全报告/贡献/变更日志/归属和编辑器配置；将架构决策和本登记表纳入文档索引。验收：新贡献者可按文档开发；安全披露路径存在。
- [x] **ENG-12 Compose 容器缺纵深加固**（复审：成立）。处理：只读根文件系统与必要 tmpfs、cap_drop、no-new-privileges、资源/进程限制、日志轮转；镜像版本/digest 明确。验收：Compose 配置校验通过，smoke 在加固配置下运行。
- [x] **ENG-13 配置/文档重复漂移**（复审：成立）。处理：Compose 共享片段；env 模板/环境变量表单一权威来源；文档生成或明确引用；备份/恢复集中 runbook；加一致性检查。验收：模板与配置一致，不再多处复制变量表。
- [x] **ENG-14 依赖公告与生产依赖分类（zod/hono/@hono/node-server/Vitest/Vite）**（复审：成立）。处理：升级可修复版本；纠正 lockfile 的 dev/optional 分类；核查 `npm ci --omit=dev` 不安装测试工具；容器扫描。验收：`npm audit --omit=dev` 无 high/critical（或记录不可达并有依据）；生产依赖树不含 Vitest/Vite。
- [x] **ENG-15 迁移/升级/备份恢复无自动化**（复审：成立）。处理：CI 覆盖空库初始化、重复启动、从当前版本升级、失败回滚、旧库拒绝、双连接并发迁移、PGlite 备份复制恢复、PostgreSQL dump/restore 往返与完整性断言。验收：CI 迁移/恢复套件通过；文档命令有测试支撑。
- [x] **ENG-16 桌面 runtime/构建不可复现、旧 dist** — 见 DESK-04；`process.execPath` 和 semver 现场解析在 DESK-04 关闭。
- [x] **ENG-17 可观测性/日志轮转** — 见 ENG-09/DESK-06。
- [x] **ENG-18 仅 Windows GHCR 镜像无附件** — 见 ENG-08。

## 二次复核后不列为缺陷的架构决策

- [~] **RLS/双数据库角色**：仓库约定明确要求应用层隔离，单连接池是有意简化；不引入 RLS，不以“缺少 RLS”作为缺陷。补偿：加强跨项目集成测试与所有查询的 projectId 约束。
- [~] **邀请 token 邮箱不绑定**：邀请是可转交的一次性高熵 bearer 链接；在邮箱未验证前，邮箱匹配会制造虚假安全感。保留 bearer 语义，但缩短暴露面、UI 明示、接受确认和审计；若未来引入邮件验证再评估邮箱绑定。
- [~] **未实现邮件/找回密码/自动更新等产品能力**：作为已知产品限制记录，不作为隐藏 bug；相关安全兜底和发布说明保持准确。

## 验证记录

- 整改前基线（2026-12-28）：`npm run verify` 通过；29 个服务端单测、构建、护栏通过；E2E 与发布验证在后续记录。
- 本表每关闭一项必须填入测试命令、测试名称或 CI 作业名；无证据不得勾选。
- 2026-12-28 最终本地门禁（Biome 格式化与新增测试后）：
  - `npm run verify`（最终）：exit 0。服务端 23 个测试文件 / 72 条通过；覆盖率 Statements 79.21%、Branches 65.72%、Functions 77.98%、Lines 84.47%；前端 14 个测试文件 / 37 条通过；typecheck、`validate:version`（0.3.0，10 个来源）、Biome lint/format（171 个源码文件，0 诊断）、build + 构建戳、`validate:config`（2 workflow、2 Compose、Action SHA/工具链、23 个环境变量交叉校验）、官方 actionlint v1.7.12（按上游 SHA-256 校验）、`guard`（重复率 0.39%，文件 ≤400 行）全部通过。
  - `npm run test:e2e`：7 条浏览器流程通过（安装/管理员创建、邀请、任务、检查关闭重开、日历周期与提醒、桌面隐藏退出、UTC 浏览器创建定期任务）。
  - `npm audit` 与 `npm audit --omit=dev`：0 漏洞（已升级并修正依赖分类）。
  - 新增 `migration-contract.integration.test.ts`（活动外键、唯一索引、游标列、所有权转移表）、`backup-restore.integration.test.ts`（PGlite 停服复制 → 重启迁移 → 项目/成员一致；外部 PostgreSQL 模式跳过）与 `read-limits.integration.test.ts`（时间线/评论 500、检查 200、目标 500 条上限），均已通过。
  - Rust 外壳单元测试：24 条通过（在 `.tools/desktop-build` 隔离镜像使用离线 Cargo 缓存；握手/HMAC、导航、配置原子写/恢复、日志轮转含 server.log 原始行）。
  - 桌面运行时：`desktop/runtime-lock.json` 由 `npm ci --omit=dev` 安装 63 个生产包；`runtime-manifest.json` 记录 Node 22.24.0（`exactMatch:true`）与 SHA-256；`desktop/scripts/smoke-runtime.mjs` 通过（PORT=0 握手、health proof、错误 token 404、POST bootstrap、两次会话、CSP、stdin 退出）。
  - 真实 Tauri 0.3.0 release（镜像构建）：WebView 连接真实窗口，自动登录 `local@pdca.local`，清 Cookie 后 reload 恢复 `/today`，`bootstrapTokenInUrl:false`，项目切换器可见。静默安装 0.3.0 到隔离目录成功；安装后的 `PDCA.exe`（不设置 `PDCA_DESKTOP_RUNTIME_DIR`，使用内置运行时 Node 22.24.0）再次通过同一 WebView 验证；本机静默卸载器未正常退出，已手动删除安装目录、快捷方式和卸载注册表项。干净机器安装/升级/卸载矩阵仍需补验（ENG-07 保持 `[~]`）。
  - 说明：在新增测试、Biome/actionlint/env 门禁脚本后再次重建的安装包，应用代码与上述已验证版本一致（运行时清单源码哈希变化）；此时宿主桌面会话拒绝创建窗口（`无法创建应用窗口：拒绝访问 (os error 5)`），未取得该清单哈希下的新 WebView 结果。后续重建运行时与冒烟测试仍通过。需要在可用的交互式桌面会话（或干净 Windows 虚拟机）补一次最终清单复验。
- GitHub Actions 实际运行记录（`main`，私有仓库，未启用 code scanning）：
  - run [52305083289](https://github.com/justinzhou0928/pdca/actions/runs/52305083289)（`072f369`）：dependency audit success；CodeQL failure：`Code scanning is not enabled for this repository`；verify 在真实 PostgreSQL 17.12 上失败于 `db.integration.test.ts` 的断言，因为测试错误地假设外部 PostgreSQL 也被 `pool.exclusive` 串行化。
  - run [52318828902](https://github.com/justinzhou0928/pdca/actions/runs/52318828902)（`1ca736d`）：CodeQL 已改为显式跳过；verify 的 20 个测试文件全部通过，但进程因预期回滚被 Vitest 记为未处理拒绝而 exit 1。
  - run [52411475001](https://github.com/justinzhou0928/pdca/actions/runs/52411475001)（`207fe23`）：类型检查、覆盖率、真实 PostgreSQL、Biome/actionlint/env 校验均通过；Browser E2E 失败于 UTC 浏览器与 Asia/Shanghai 业务时区导致的日期错位。
  - 根因修复（`b930403`）：创建定期任务时前端提交创建者浏览器 IANA 时区，服务端校验并随系列持久化（缺省回退 `PDCA_TIMEZONE`），新增 UTC 浏览器 E2E 与 API 集成测试；Playwright 默认时区/语言也固定为测试环境。
  - run [52412930602](https://github.com/justinzhou0928/pdca/actions/runs/52412930602)（`b930403`）：**全部作业成功**。verify 作业的 Typecheck/coverage/build/guard、Playwright 安装、Browser E2E（7 条通过，含 UTC 场景）、PostgreSQL dump/restore roundtrip（`projects=2, migrations=4`）均 success；dependency audit success；dependency review 仅在 PR 运行而跳过；CodeQL 因仓库未启用 code scanning 显式跳过。
- 截至 2026-12-29 收尾，`main` 与 `origin/main` 同步，工作区干净；代码提交 `b930403` 及随后记录证据的文档提交均通过 GitHub Actions CI，最终本地门禁与远端 CI 均通过。
- GitHub 仓库配置只读查询（2026-12-28）：`environments total=0`、`actions variables total=0`、`actions secrets total=0`。因此 `release` 环境审批保护与 `ENABLE_CODEQL` 变量尚未配置；CodeQL 未验证。
- 尚未能在本机执行的环境项：CodeQL（需仓库启用代码扫描，私有仓库通常需要 GitHub Advanced Security）、Windows 干净机器安装/升级/卸载完整矩阵；Docker 容器 smoke 已由 GitHub Release run 52438744223 实际执行并通过。
- 2026-12-29 真实 PostgreSQL 本地实测（官方 Windows 便携版 PostgreSQL 17.6，位于忽略目录 `.tools`，测试库可丢弃）：
  - `PDCA_TEST_DATABASE_URL=... npm run test:coverage -w @pdca/server`：22 个测试文件 / 71 条通过，1 个文件 / 1 条跳过（`backup-restore.integration.test.ts` 为 PGlite 专属）；覆盖率 Statements 79.1%、Branches 65.07%、Functions 78.68%、Lines 84.35%。此前外部 PostgreSQL 下失败的两个测试均属测试自身的错误假设：`db.integration.test.ts` 的串行断言与预期回滚未处理拒绝；本次还修复了 `desktop-session.integration.test.ts` 依赖“库里没有其他测试留下的管理员”的状态依赖（beforeEach `db.reset()`）。
  - `PDCA_PG_BIN=... PDCA_TEST_DATABASE_URL=... npm run test:backup-restore`：通过。流程为 `pg_dump --format=custom` → 新建临时库 → `pg_restore` → 验证标记行、`app.projects` 与 `app.schema_migrations` 计数（projects=1, migrations=4）→ 删除探针行/临时库；CI 用 `PDCA_PG_CONTAINER` 在 `postgres:17.12-alpine` 容器内执行相同脚本，并已随 `v0.3.0` 的 main/Release CI 作业实际运行。
- 2026-12-29 发布前二次复核（独立代码审计 + 全量门禁）确认并修复的隐藏问题：
  - 首次安装 `POST /api/setup/apply` 在创建管理员阶段失败后关闭连接池，但 `identity/auth.ts` 仍缓存旧池的 Better Auth/Drizzle 实例，同一进程重试会永久失败；改为按连接池缓存认证实例，并支持“账号已创建、角色未授予”时的同凭据幂等重试。`bootstrap.integration.test.ts` 新增重试用例。
  - `worklog-service.ts` 在读取任务后、锁定目标前检查取消状态，外部 PostgreSQL 下可与任务取消并发写入工时；改为按“目标 → 任务行”顺序加锁后重读状态。
  - `db:migrate` CLI 只读 `DATABASE_URL`，忽略安装向导写入的 `pdca.config.json`；改为与启动路径共用 `resolveDatabase` 选择逻辑。
  - 日历/周检查/Today 内部复用目标列表 500 条上限导致第 501 个目标被静默遗漏；内部消费者改为不受 API 上限约束，最新检查改用 `DISTINCT ON`（`read-limits.integration.test.ts` 覆盖 502 个目标的日历与周检查结果）。
  - 归档项目仍被周期任务调度器物化；候选查询排除归档项目，恢复后继续按窗口补齐。单条损坏系列改为独立保存点隔离，不再回滚整批。远期重复规则按真实首个发生日扩展初始窗口，避免“每周一”但 `dtstart` 不是周一时返回 400。`calendar.integration.test.ts` 新增 3 条用例。
  - 前端修复：`/join` 因回调身份变化或刷新失败永久 loading；周视图按浏览器本地时刻换算服务端周键导致跨时区跳周；Today 日历 `keepPreviousData` 在切换项目后短暂显示上一项目事件；旧会话/匿名阶段的 401 清空新会话缓存；退出失败停留在 loading；归档项目后项目列表与详情路由未刷新。新增 `JoinPage.test.tsx`、`week-range.test.ts` 及 `auth.test.tsx` 代际/恢复用例。
  - 其他：工时事件摘要正确显示数字分钟数；所有权转移接管待邀请成员时清理令牌哈希；桌面 `desktop/scripts/set-version.mjs` 仅为转发层，已删除并由 `desktop/package.json` 直接调用根脚本；桌面配置文档修正 `authSecret` 强度校验与 `server.log` 轮转说明，配置测试改名为未知字段容忍测试并使用符合 Node 校验的密钥。
  - 已知残余：全天任务/目标日期仍以绝对时刻保存，跨时区查看或编辑可能偏移，已记入 `CHANGELOG.md` 的已知限制。
  - 本次复核最终本地门禁：`npm run verify` exit 0（服务端 23 个测试文件 / 78 条通过，覆盖 Statements 79.97%、Branches 66.95%、Functions 79.49%、Lines 85.26%；前端 16 个文件 / 45 条通过；Biome 173 个文件 0 诊断；重复率 0.44%，全部文件 ≤400 行）；`npm run test:e2e` exit 0（7 条浏览器流程全部通过，含修复后的邀请接受流程）。
  - 首次 `v0.3.0` 发布运行暴露两处发布链路缺陷：Windows 作业先执行根构建写入构建戳、再运行 `set-version` 改写锁定输入，导致运行时准备阶段判定 dist 过期；容器构建阶段未复制根 `scripts/`，`npm run build` 找不到 `build-stamp.mjs`。已将版本同步移到根构建之前、在 Docker 构建阶段复制 `scripts/`，随后重新触发同一版本发布。
  - 容器 smoke 进一步暴露：安装向导挂载期间 `/api/livez` 落入通用 `/api/*` 的 503 兜底，容器存活探针在首次安装前永远失败。已为 setup 阶段提供独立的 `/api/livez`（200）与 `/api/readyz`（503），并新增 `setup-app.test.ts` 用例。
  - 继续执行容器 smoke 暴露生产镜像包含 `node_modules/vitest`：根锁文件中 Vitest/Vite 因 `better-auth` 的可选 peer 被标记为 `devOptional`，`npm ci --omit=dev` 仍会安装。运行时安装改为 `npm ci --omit=dev --omit=optional`（本地隔离验证 117 个包，Vitest/Vite/Playwright 均不存在，Better Auth 与 PGlite 保留）；同时发现 `docker/metadata-action` 默认自动追加 `latest` 与 RELEASE.md 的不可变标签约定冲突，已设置 `flavor: latest=false`。
  - 容器 smoke 后续暴露：`--tmpfs /data` 覆盖了镜像内 `/data` 的 node 属主，非 root 进程无法写入 PGlite 与 `pdca.config.json`，首次安装 `setup/apply` 返回 500；smoke 与 RELEASE.md 示例改为 `--tmpfs /data:rw,mode=1777`。Windows 构建的 `actions/attest-build-provenance` 在用户所有的私有仓库上被 GitHub 拒绝（功能仅公开仓库可用），已按仓库可见性/`ENABLE_ATTESTATIONS` 变量门控，私有发布保留 SBOM 与 SHA-256。
  - `v0.3.0` 最终发布成功（run 52438744223）：Verify and E2E、Windows 安装包、Linux 容器、GitHub Release 全部 success；Release 附件为 `PDCA-0.3.0-setup.exe`、`PDCA-0.3.0-portable.zip`、`pdca-windows-runtime.spdx.json`、`SHA256SUMS.txt`、`container-digest.txt`。桌面 Tauri 产品名同步改为 ASCII `PDCA`，原始构建文件名不再包含中文。
