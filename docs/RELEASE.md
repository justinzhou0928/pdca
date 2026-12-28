# 发布与 CI/CD

仓库使用 GitHub Actions 在推送 `v*` tag 后自动测试、构建并发布。工作流文件见 [release.yml](../.github/workflows/release.yml)。

## 1. 触发一次发布

使用语义化版本 tag，例如 `vMAJOR.MINOR.PATCH`：

```bash
git tag v0.1.0
git push origin v0.1.0
```

- 只有推送 tag 才会触发；普通分支推送和 Pull Request 不会触发此工作流。
- Windows 版本的版本号由 tag 通过 `desktop/scripts/set-version.mjs` 写入 `desktop/package.json`、`desktop/package-lock.json`、`desktop/src-tauri/tauri.conf.json` 与 `desktop/src-tauri/Cargo.toml`，不需要手动提交。
- 带 `-` 的预发布 tag（例如 `v0.2.0-beta.1`）会被标记为 GitHub Pre-release，并且不会移动容器镜像的 `latest`。
- 发布失败时可在 GitHub Actions 页面重新运行该工作流；修复后建议使用新的版本 tag，避免覆盖已经发布的版本。

## 2. 工作流做了什么

```text
test（Ubuntu）
   ├── verify + Playwright E2E
   ├── windows-portable（Windows） ── 安装包 + 便携 zip + SHA-256
   └── container（Ubuntu） ────────── 构建并推送 GHCR 镜像
                    │
                    ▼
            github-release（GitHub Release）
```

| 作业 | 运行环境 | 结果 |
|---|---|---|
| `test` | `ubuntu-latest` | `npm run verify`（类型检查、单测覆盖率、构建、guard）和 Playwright E2E；任一失败则后续不发布 |
| `windows-portable` | `windows-latest` | 构建 shared/server/web；安装 Rust stable 与桌面依赖；用 tag 版本构建 Tauri 外壳，生成 `PDCA-<版本>-setup.exe`、`PDCA-<版本>-portable.zip` 和 `SHA256SUMS.txt`；运行运行时冒烟测试 |
| `container` | `ubuntu-latest` | 用根目录 `Dockerfile` 构建 `linux/amd64` 镜像并推送到 GitHub Container Registry |
| `github-release` | `ubuntu-latest` | 等 Windows 与容器都成功后，创建 GitHub Release 并上传安装包、便携压缩包与校验文件 |

## 3. 发布产物与获取方式

### Windows 安装包与便携包

GitHub Release 附件：

- `PDCA-<版本>-setup.exe`：Tauri/NSIS 按当前用户安装的安装包，普通用户权限即可运行安装。
- `PDCA-<版本>-portable.zip`：免安装压缩包，解压后运行 `PDCA.exe`。
- `SHA256SUMS.txt`：Windows PowerShell 校验示例：

  ```powershell
  Get-FileHash .\PDCA-0.1.0-setup.exe -Algorithm SHA256
  Get-FileHash .\PDCA-0.1.0-portable.zip -Algorithm SHA256
  Get-Content .\SHA256SUMS.txt
  ```

此外，GitHub Actions 的 artifact `pdca-windows-artifacts` 也会保留 14 天，供发布前下载验证。Windows 版本依赖系统 WebView2 Runtime，产物不包含其离线安装器；用户数据默认在 `%APPDATA%\PDCA`，与服务器版不自动同步；详见 [离线桌面版文档](DESKTOP.md)。

### Linux 容器镜像

镜像推送到仓库对应的 GHCR 命名空间（当前远端为 `justinzhou0928/pdca`）：

```text
ghcr.io/justinzhou0928/pdca:v0.1.0
ghcr.io/justinzhou0928/pdca:0.1.0
ghcr.io/justinzhou0928/pdca:latest
```

- `latest` 只在正式版本（tag 不含 `-`）时更新。
- 拉取并运行（首次发布前需要仓库有可用的 GHCR 权限）：

  ```bash
  docker pull ghcr.io/justinzhou0928/pdca:v0.1.0
  docker run -d --name pdca -p 127.0.0.1:3000:3000 \
    -v pdca-data:/data \
    -e BETTER_AUTH_SECRET=至少32字节的随机串 \
    -e BETTER_AUTH_URL=http://localhost:3000 \
    ghcr.io/justinzhou0928/pdca:v0.1.0
  ```

- 镜像只包含 `linux/amd64`；如需 ARM 或更多架构，可在工作流中增加 `platforms` 与 QEMU 构建。
- 如果镜像包保持私有，拉取前先登录：`echo <具有 read:packages 权限的 PAT> | docker login ghcr.io -u <GitHub 用户名> --password-stdin`。可在 GitHub 的包设置中把镜像可见性改为 Public。
- 镜像不包含 TLS 反向代理；HTTPS、环境变量与备份见 [部署说明](DEPLOY.md)。

## 4. 所需配置与密钥

- 仓库启用 GitHub Actions 即可，无需额外 Secrets；发布使用自动提供的 `GITHUB_TOKEN`。
- 工作流已显式声明最小权限：测试与构建作业 `contents: read`，容器作业增加 `packages: write`，发布作业 `contents: write`。
- 如果组织或仓库限制了 `GITHUB_TOKEN` 权限，需要在仓库 Settings → Actions → General → Workflow permissions 中允许工作流创建 Release 和写入 packages；也可以改用具有 `write:packages`、`repo` 权限的个人令牌，但不要提交令牌到仓库。
- Windows 产物当前**未签名**。如果需要消除 SmartScreen 未知发布者提示，需要在工作流中接入代码签名证书（例如 Azure Trusted Signing 或其他签名服务），这不是本次范围。
- 首次成功推送镜像后，GitHub 会在仓库下创建同名 Package；其可见性由 GitHub 包设置控制，不由仓库文件决定。

## 5. 本地复现

工作流中的步骤均可在本地按相同顺序执行：

```bash
# test 作业
npm ci
npm run verify
npx playwright install chromium   # 本地 E2E 默认使用已安装的 Chrome；这一步仅在改用 Chromium 时需要
npm run test:e2e

# 本地没有 Chrome 时，可显式按 CI 方式使用 Playwright Chromium
# PowerShell: $env:CI = "1"; 然后运行 npm run test:e2e

# windows-portable 作业
npm run build
cd desktop
npm ci
npm run dist:win                  # 生成 release/PDCA-<version>-setup.exe 与 portable.zip
npm run smoke:runtime
```

Linux 容器作业使用根目录 `Dockerfile`；本地构建需要 Docker：

```bash
docker compose build pdca
```

## 6. 当前验证范围

- 发布工作流已在 `v0.2.0` 实际运行成功：`test`、`windows-portable`、`container`、`github-release` 全部通过，Windows 安装包/便携包与 SHA-256 文件均发布到 GitHub Release，容器镜像已推送到 GHCR。
- `v0.2.0` 的 Windows 产物在 GitHub Actions 的 Node 22 运行时下存在扩展路径前缀兼容问题，无法启动；该 Release 已被标记为预发布并注明原因。
- `v0.2.1` 已修复该问题并再次完整运行发布工作流：4 个作业全部成功，GitHub Release `v0.2.1` 已发布 Windows 安装包（30.3 MiB）、便携包（48.7 MiB）与 `SHA256SUMS.txt`。
- `v0.2.1` 正式安装包已从 GitHub Release 下载并验证摘要：ProductVersion 0.2.1、内置 Node 22.24.0，静默安装、启动、自动登录、界面创建任务和卸载清理全部通过。
- 代码签名尚未完成：仓库没有配置签名密钥，本机也没有可用的受信任代码签名证书；未使用自签名证书冒充签名。
