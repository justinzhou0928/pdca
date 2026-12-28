# PDCA 工作台 · 离线桌面版

Windows 离线 Electron 壳，复用仓库中的 Hono 服务、React 前端与内置 PGlite。

```powershell
npm install
npm run prepare:runtime
npm start
```

生成 Windows 免安装单文件：

```powershell
npm run dist:win   # release/PDCA-<version>-portable.exe
```

完整说明（数据目录、自动登录、备份恢复、免安装产物与发布流程）见 [docs/DESKTOP.md](../docs/DESKTOP.md)，推送 tag 自动发布见 [docs/RELEASE.md](../docs/RELEASE.md)。
