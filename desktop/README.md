# PDCA 工作台离线桌面版

Windows 离线 Tauri 2 桌面版：外壳只负责窗口、菜单与生命周期，业务仍复用仓库中的
TypeScript 服务端、React 前端与内置 PGlite。Rust 只在构建阶段编译桌面外壳，终端用户
不需要安装 Rust 或 Node，但系统需要 WebView2 Runtime。

```powershell
# 在仓库根目录
npm install
npm run build

# 在 desktop 目录
npm install
npm start            # 先整理运行时，再启动 Tauri 开发窗口
npm run dist:win     # 生成安装包与便携压缩包
npm run smoke:runtime
```

产物位于 `desktop/release`：

- `pdca-project_<版本>_x64-setup.exe`：按当前用户安装，无需管理员权限。
- `pdca-project_<版本>_x64-portable.zip`：解压后直接运行 `pdca-project.exe`。

构建需要 Node.js 22+、Rust stable 1.97+、MSVC 生成工具与 Windows SDK。完整说明（数据目录、
自动登录、WebView2 前提、备份恢复、构建与已知限制）见
[docs/DESKTOP.md](../docs/DESKTOP.md)，发布流程见 [docs/RELEASE.md](../docs/RELEASE.md)。
