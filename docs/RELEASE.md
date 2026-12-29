# 发布与 CI/CD

本仓库有两级流水线：

- [ci.yml](../.github/workflows/ci.yml)：所有 `main` 推送和 Pull Request 必须运行类型检查、Biome lint/format、服务端覆盖率、前端测试、真实 PostgreSQL 集成矩阵、构建、配置校验、护栏与浏览器 E2E；同时运行依赖漏洞审计与依赖评审，并在代码扫描可用时运行 CodeQL。
- [release.yml](../.github/workflows/release.yml)：只有推送 `v*` tag 才触发，负责 Windows 构建、SBOM、来源证明、多架构镜像和 GitHub Release。

## 1. 触发一次发布

```bash
git tag v0.3.0
git push origin v0.3.0
```

- 发布前必须先在 `main` 上通过 CI。tag 直接触发发布，因此不要把未通过 main CI 的提交打 tag。
- 发布工作流使用受保护的 GitHub Environment `release`；维护者应在仓库 Settings → Environments 中为它配置 required reviewers，避免任何有 tag 推送权限的人直接发布。
- 预发布 tag（含 `-`）仍会被标记为 GitHub Pre-release；稳定 tag 发布为正式 Release。容器镜像只推送不可移动的 tag，不再自动维护 `latest` 或主版本浮动标签。

## 2. 工作流结构

```text
CI（main / PR）
   ├── verify：类型检查 + 全量服务端覆盖率 + 前端测试 + 构建 + 配置校验 + guard
   │            + 真实 PostgreSQL 集成矩阵 + Playwright E2E
   ├── audit：npm audit --audit-level=high
   ├── dependency-review（PR）
   └── codeql：JavaScript/TypeScript 静态分析（仓库变量 ENABLE_CODEQL=true 且代码扫描可用时）

Release（v* tag）
   ├── test（verify + E2E）
   ├── windows-portable（release environment）
   │     └── PDCA.exe → 打包 → SBOM → SHA256SUMS → provenance
   └── container（release environment）
         └── buildx amd64+arm64 → SBOM/provenance → push → cosign sign → 容器 smoke
                   │
                   ▼
             github-release（release environment）
```

| 作业 | 结果 |
|---|---|
| `verify` | `npm run verify`（含前端测试、全服务端覆盖率门禁、配置校验）与 E2E；CI 在真实 PostgreSQL 服务上再跑一遍数据库集成测试 |
| `audit` / `dependency-review` / `codeql` | 生产及开发依赖漏洞、PR 依赖变化；CodeQL 需仓库先启用 code scanning（私有仓库需要 GitHub Advanced Security）并设置 Actions 变量 `ENABLE_CODEQL=true`，否则该作业显式跳过而不是伪装通过 |
| `windows-portable` | 构建 PDCA.exe、生成 NSIS 安装包与便携包、生成 SPDX JSON SBOM、SHA-256、GitHub build provenance；任何步骤失败都不发布 |
| `container` | 构建 `linux/amd64` 与 `linux/arm64` 镜像，推送精确版本 tag，生成 SBOM 与 provenance，用 cosign keyless 签名，并在推后运行容器 smoke |
| `github-release` | 仅在 Windows 构建和容器作业都成功后创建/更新 GitHub Release |

## 3. 发布产物

### 平台支持矩阵

| 平台 | 官方交付 | 架构 | 明确不在交付范围 |
|---|---|---|---|
| Windows 10/11 桌面 | NSIS 安装包与便携 ZIP；运行时 SBOM、SHA-256、来源证明 | x64 | Windows ARM64/x86、自动更新、macOS/Linux 桌面壳 |
| Linux 服务器 | GHCR 多架构 OCI 镜像（不可变 digest + SBOM/provenance/cosign）；支持从源码按锁定工具链构建 | amd64、arm64 | 离线 OCI tar、Linux 原生二进制/安装包 |
| macOS | 不在官方发布范围 | — | 桌面壳、预构建产物 |

Linux 采用原子化容器交付而非离线 tar 是明确的范围决策：容器镜像包含固定工具链、生产依赖与前端构建产物，镜像 digest 由发布流程输出；需要离线传输时可自行用标准工具执行 `docker pull`/`docker save`。若未来需要离线 OCI tar 或 Linux 原生归档，必须作为新交付物补齐签名、SBOM、校验和与升级/回滚验证后再纳入发布。

### Windows

- `PDCA-<version>-setup.exe`：NSIS 当前用户安装包。
- `PDCA-<version>-portable.zip`：`PDCA.exe` 与运行时。
- `pdca-windows-runtime.spdx.json`：运行时的 SPDX SBOM。
- `SHA256SUMS.txt`：所有 Windows 发布文件的 SHA-256。
- GitHub artifact attestation（仅公开仓库或账号/仓库已启用该功能时）：由 `actions/attest-build-provenance` 关联到每个文件摘要，可通过 GitHub CLI 验证来源；用户所有的私有仓库该功能不可用，此时跳过该步骤并保留 SBOM 与 SHA-256。
- SBOM 与来源证明解决“谁构建、构建了什么”的可追溯性；SHA-256 用于校验文件完整性。

### Linux 容器

- `ghcr.io/<owner>/<repo>:v<version>` 与 `ghcr.io/<owner>/<repo>:<version>`，均为精确版本且不可移动。
- 支持 `linux/amd64`、`linux/arm64`。
- 镜像 digest 以 `container-digest.txt` 作为 Release 附件；镜像的 provenance/SBOM 由 buildx 附加到 registry，容器签名由 cosign keyless 绑定到 digest。
- 拉取示例：

  ```bash
  echo <具有 read:packages 权限的 PAT> | docker login ghcr.io -u <GitHub 用户名> --password-stdin
  docker pull ghcr.io/<owner>/<repo>:<version>
  docker run -d --name pdca -p 127.0.0.1:3000:3000 \
    --read-only --tmpfs /tmp --tmpfs /data:rw,mode=1777 \
    --security-opt no-new-privileges:true --cap-drop ALL \
    -e BETTER_AUTH_SECRET="$(openssl rand -hex 32)" \
    -e BETTER_AUTH_URL=http://localhost:3000 \
    ghcr.io/<owner>/<repo>:<version>
  docker compose logs -f pdca   # 首次启动日志中的安装令牌
  ```

  镜像不包含 TLS 反向代理；生产部署请按 [部署说明](DEPLOY.md) 使用受信代理，并用 secret 管理 `BETTER_AUTH_SECRET`、安装令牌和指标令牌。

- 当前没有另外发布 Linux 原生二进制或离线 OCI tar；Linux 服务器使用 GHCR 镜像或从源码构建。macOS/Linux 桌面壳仍不在发布范围。

## 4. 版本与审批

- 发布版本必须在所有 workspace 清单、desktop 清单、`Cargo.lock`、文档和产物之间一致；`npm run set-version -- <semver>` 负责同步，CI 校验 workspace/desktop 版本一致。
- `registry` 不允许覆盖已发布 tag；如需修复，发布新 patch 版本，不重打同一 tag 覆盖附件。
- 发布环境 `release` 应配置 required reviewers；只有通过 CI 和审批后才执行 container/windows/release 作业。没有这个保护时，workflow 结构本身无法替代 GitHub 权限控制。
- 回滚原则：
  1. 数据库迁移必须前向兼容上一应用版本；破坏性变更先发布 expand 阶段，再在后续版本 contract。
  2. 回滚应用时固定上一不可变镜像 digest/安装包，不修改已发布 tag；PGlite 部署依赖发布前停机备份和 `desktop-config.json`/`pdca.config.json` 的成对恢复。
  3. 发现坏版本时立即停止晋升并标记 Release 为 prerelease/发布撤回说明，发布新 patch；保留数据库备份与上一 digest。

## 5. 所需配置与密钥

- GitHub Actions 自动提供 `GITHUB_TOKEN`；权限在 workflow 中最小化声明。
- 受保护 environment `release` 配置审阅人。
- Container：GitHub OIDC + GHCR `packages: write`；cosign keyless 签名依赖 `id-token: write`。
- 可选：把 Release 环境设置为仅允许受保护分支/tag 引用。

## 6. 当前状态与限制

- 最新 `v0.3.0` 发布成功（[run 52438744223](https://github.com/justinzhou0928/pdca/actions/runs/52438744223)：Verify and E2E、Windows 安装包、Linux 容器、GitHub Release 全部 success）；Release 已发布 5 个附件：`PDCA-0.3.0-setup.exe`、`PDCA-0.3.0-portable.zip`、`pdca-windows-runtime.spdx.json`、`SHA256SUMS.txt`、`container-digest.txt`。`v0.2.1` 发布与本地安装/启动/卸载验证见历史记录；`v0.2.0` 的 Node 22 扩展路径问题已修复并回标为预发布。
- 发布工作流已实际验证多架构镜像、容器签名与推后 smoke（含首次安装向导和 `/api/readyz`）；Windows 安装包由发布工作流从源码构建并生成 SBOM 与 SHA-256。用户所有的私有仓库不支持 GitHub artifact attestation，Windows 的 provenance 步骤按条件跳过；容器仍由 buildx 生成 provenance/SBOM 并用 cosign 签名。
- `/data` 使用 `--tmpfs /data:rw,mode=1777`（或 Compose 命名卷）时，非 root 容器用户才能写入 PGlite 数据与 `pdca.config.json`；直接挂载默认 root 权限的 tmpfs 会导致首次安装保存失败。
- Windows 升级回滚、干净机器安装/卸载矩阵、离线/无 WebView2 的真实设备 smoke 仍需真实测试机验证。
