# 文档索引

本项目是自托管、跨语言的 PDCA 目标与任务管理工具（v2）。项目入口见 [README](../README.md)。

## 阅读顺序

| 文档 | 内容 |
|---|---|
| [架构说明](ARCHITECTURE.md) | 产品边界、领域模型、模块划分、权限与隔离、API、前端页面 |
| [数据库说明](DATABASE.md) | 默认 PGlite / 外部 PostgreSQL、运行模式、迁移、备份、项目隔离约定 |
| [部署说明](DEPLOY.md) | 本地启动、生产构建、首次安装向导、环境变量、反向代理、HTTPS、备份与限制 |
| [离线桌面版](DESKTOP.md) | Windows Tauri 2 壳、安装包与便携包、自动本地登录、数据目录、备份恢复 |
| [发布与 CI/CD](RELEASE.md) | 推送 tag 自动测试、构建 Windows 安装包与便携包并推送 GHCR 镜像、创建 GitHub Release |
| [.env.example](../.env.example) | 环境变量模板 |
| [审计整改登记表](audit/REMEDIATION-REGISTER.md) | 工业级审计逐项登记、二次复核、修复与验证证据、外部阻塞与已知限制 |
| [PDCA v1.0 范围与验收](plans/v1.0-baseline.md) | 最小完整循环、明确不做项和端到端验收场景 |
| [国际化规范](plans/i18n.md) | 语言回退、文案与错误、日期格式和双语测试约定 |
| [安全策略](../SECURITY.md) | 私密漏洞报告渠道与部署安全边界 |
| [变更日志](../CHANGELOG.md) | 版本变更与已知限制 |
| [贡献指南](../CONTRIBUTING.md) | 开发环境、必跑检查、代码约定与许可证说明 |

## 功能文档

| 文档 | 内容 |
|---|---|
| [日历、定期任务与提醒](features/calendar-recurrence-reminders.md) | 需求拆分、Outlook/React 生态调研、数据模型、第一阶段实现与整改后变更 |

## 设计资料

- [页面原型](design/prototype/index.html)：视觉与信息结构参考
- [页面截图](design/screenshots/)：当前界面截图
- [今日页日历效果图](design/prototype/calendar-today.html) / [截图](design/screenshots/calendar-today-mockup.png)：日历、定期任务、界面内提醒
- [新建定期任务弹窗效果图](design/prototype/recurring-task-dialog.html) / [截图](design/screenshots/recurring-task-dialog-mockup.png)：重复规则与提醒设置
- [今日页实现截图](design/screenshots/calendar-today-live.png)：品牌化 Hero、一屏月历 + 当天安排栏 + 界面内提醒
- [年视图实现截图](design/screenshots/calendar-year-live.png)：12 个月份卡片、事件色条与跨年浏览
- [新建任务弹窗实现截图](design/screenshots/new-task-dialog-live.png)：统一任务弹窗中的重复与提醒设置
- [目标页实现截图](design/screenshots/objectives-live.png) / [目标详情](design/screenshots/objective-detail-live.png)：目标卡片、关键结果与任务拆解
- [任务页实现截图](design/screenshots/tasks-live.png) / [周检查](design/screenshots/weekly-live.png)：行动项清单与周检查工作台
- [登录页实现截图](design/screenshots/login-live.png) / [平台管理](design/screenshots/admin-live.png)：品牌分栏登录与平台概览
- [首次运行安装向导截图](design/screenshots/setup-wizard-live.png)：Linux 服务器首次启动时选择内置 PGlite 或外部 PostgreSQL

视觉语言：靛蓝 → 紫品牌渐变、柔和画布光晕、玻璃质感壳层与统一的 PageHero 页头；装饰克制，优先保证信息层级与可读性。

## 当前版本边界

- v2 没有 v1 数据、接口或页面兼容层；旧 `items / plan_nodes / logs / reviews / actions` 模型已删除。
- 默认数据库是内置 PGlite；外部 PostgreSQL 通过 `DATABASE_URL` 连接，两种模式共用同一套 schema 与业务代码。
- 项目隔离与角色权限在应用层执行，不使用数据库 RLS 或多套数据库角色。
- 任务提醒在界面内显示：顶部铃铛打开跨日期的提醒中心，今日页当天安排栏按选中日期展示；Windows 桌面版可发送系统通知（应用运行时，Tauri 官方通知插件）。提醒与通知只负责告知和导引，不直接完成任务；安装版与便携版都不要求管理员。完整边界见 [功能边界、权限与设计目的](features/feature-boundaries.md)。系统不依赖邮件服务器。
- 当前没有邮箱验证、找回密码、评论编辑/删除、任务删除接口。
- 界面支持 `zh-CN` 与 `en`；语言、内容语言与业务时区相互独立。详见 [国际化规范](plans/i18n.md)。
- 平台管理员由受安装令牌保护的安装流程或桌面引导流程创建，首个普通注册用户不会自动成为管理员。
