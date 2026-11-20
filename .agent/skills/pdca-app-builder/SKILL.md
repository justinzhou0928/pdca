---
name: pdca-app-builder
description: 构建和维护自托管、多用户、中文优先的 PDCA 任务管理工具（Node.js + TypeScript + PostgreSQL）。
version: 2.0.0
---

# PDCA 任务管理应用构建技能

## 何时使用

- 从零生成 PDCA 任务管理工具
- 为现有应用增加事项、执行记录、复盘、改进项、周复盘
- 修复 PDCA 闭环断点，例如“有任务无复盘”“有复盘无改进项”
- 审查代码是否偏离当前架构：单库、共享表、`tenant_id` + RLS

## 前置阅读

开始实现前必须完整阅读根目录 `AGENT.md`。若本技能与 `AGENT.md` 冲突，以 `AGENT.md` 为准。

## 当前架构事实

- PostgreSQL 18，单库 `pdca`；业务在 `app`，租户边界在 `tenancy`，身份在 `auth`。
- 业务表共享存储，靠 `tenant_id` + RLS 隔离，不是每租户一个库或 schema。
- Better Auth 负责登录、会话、管理员插件和组织插件；自助注册关闭。
- 当前正式可用的是每个账号一个个人空间；团队界面和邀请流程属于第二阶段。
- 运行时必须用非超级用户 `pdca_app`；owner 只用于迁移和运维。
- 迁移是手写 SQL，账本在 `app._migrations`，不使用 `drizzle-kit` 生成。
- 业务时间统一 `timestamptz`；API 返回 Unix 毫秒，展示层格式化。

## 工作原则

1. 只做最小纵向切片：迁移 → schema → service → 路由 → 页面 → 测试。
2. 业务规则放 service 层，路由和组件只做校验、编排、展示。
3. 不引入微服务、GraphQL、tRPC、消息队列、复杂状态机。
4. 新增表必须明确归属：业务进 `app`，租户边界进 `tenancy`，身份进 `auth`。
5. 认证表不加业务字段、不加 RLS；业务表不能绕过 `tenant_id`。
6. 任何删除有业务数据的租户或用户，都必须显式确认并走事务清理，禁止静默级联。
7. 每完成一个切片，运行完整质量门禁并汇报结果。

## 执行流程

### Plan

- 读 `AGENT.md`，确认当前阶段和验收标准。
- 检查仓库现状，列出“已有 / 缺失 / 风险”。
- 选择最小可交付切片，写清本轮不做什么。

### Do

1. 数据库迁移
2. Zod 请求/响应 schema
3. service 层业务规则
4. Hono 路由
5. React 页面或组件
6. 单元测试或 API 集成测试

### Check

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```

需要重置测试数据时：

```bash
npm run db:cleanup:test
```

### Act

- 修复失败项。
- 把新规则写进 `AGENT.md` 或代码注释。
- 汇报 Plan / Do / Check / Act，并说明遗留风险。

## 禁止事项

- 不把业务规则写进 React 组件或 Hono 路由。
- 不让应用使用 owner 连接。
- 不在 `auth` schema 加业务列、RLS 或业务迁移。
- 不在未确认的情况下删除 `tenant_id`、RLS、团队表或认证表。
- 不把团队功能描述成已完成；团队 UI 属于第二阶段。
- 不使用 `any` 绕过类型检查。
- 不恢复 SQLite 或 `data/` 文件作为运行时数据源。
- 不一次性生成所有阶段的代码。

## 质量检查清单

- [ ] `npm run typecheck` 通过，包含 e2e
- [ ] `npm test` 通过，覆盖状态流转和复盘闭环
- [ ] `npm run test:e2e` 通过
- [ ] `npm run build` 通过
- [ ] 业务表仍在 `app`，`tenant_id` 与 RLS 未被绕过
- [ ] 删除用户/租户有预览、确认和事务清理
- [ ] API 入参全部经过 Zod 校验
- [ ] 文档没有把“已实现”和“第二阶段”混写