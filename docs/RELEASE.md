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

- Windows 安装包与便携包已在本地由 Tauri CLI 成功生成；便携包已做真实窗口、自动登录、任务持久化与优雅退出验证（见 [DESKTOP.md](DESKTOP.md) 第 8 节）。
- 本次修改尚未在 GitHub Actions 上实际触发运行；首次推送 tag 后需要在 Actions 页面确认 Windows 打包、`container` 与 `github-release` 作业结果。Windows 作业使用 `dtolnay/rust-toolchain@stable` 与 MSVC 生成环境；首次构建需从 GitHub 下载 NSIS 工具链。
- 安装包已生成但未在本机执行安装；本机也没有 Docker，容器作业仍未在本地复现。
