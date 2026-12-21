# 方案与节点（P 结构化 · 分支树）+ 检查抽屉（C）设计稿 v2

> 状态：**已实施**（2026-12-21，S1-S4 全部落地，verify + 8 条 e2e 通过）。实现与原稿的两处细化：① 错别字判定采用启发式「等长且差异 ≤2 字符」不写日志（编辑本身仍保存）；② 重排接口要求覆盖同级全部条目，防止部分列表悄悄改写位次。

## 1. 目标与定位

当前 P（计划）只有 `items.goal` 一个自由文本框，"怎么达成"没有结构，导致：

- D 阶段的执行记录无法对齐到具体步骤，看不出"做到哪了"；
- C 阶段检查时只能凭记忆对照，缺乏客观完成证据；
- 计划中途调整（拆节点、改方案）不留痕。

本设计把 P 升级为**节点 ▸ 方案分支树**：节点定"分几步"，方案定"每步具体做什么"，逐条勾选留痕；C 检查移入抽屉，详情页主区让位给"计划 → 执行"主线。

术语：**节点**（分支主标题）、**方案**（节点下的可勾选条目）。不新增其他实体。

## 2. 信息结构（markdown 同构的两级树）

```
# 事项标题                        ← items.title
  整体完成标准：……                ← items.goal（保留，一句话验收标准）
## 1. 拆分旧组件、梳理数据依赖     ← 节点（kind=node）
   - [x] 列出 14 个组件的依赖关系图        ← 方案（kind=plan，parent_id=节点）
   - [x] 确定 3 个可独立替换的边界，产出重构清单
## 2. 新表格内核替换与接口联调
   - [x] 虚拟滚动 + 列冻结迁移
   - [x] 联调 3 个聚合接口
   - [ ] 覆盖导出链路回归
## 3. 预发性能验收 + 旧入口下线
   - [ ] 首屏、翻页、导出三项指标压测
   - [ ] 灰度 10% 观察 2 天后摘除旧路由
```

渲染（行式分支树，无网格边框，密度接近清单）：

- 节点行：▾ 折叠符 + 加粗标题 + `2/3` 计数徽标 + 行尾复选框；悬停浮现 ↑↓/编辑/删除。
- 方案行：缩进 + 竖线/横线连接线（树形引导线）+ 方案文本 + 行尾复选框；完成→划线变灰 + 完成日期；悬停浮现编辑/删除。
- **节点复选框是推导态**：全部子方案勾选=节点勾选（标题划线）；点击节点复选框=批量勾选/取消其全部方案（一次事务、一条汇总日志）。空节点（无方案）不允许勾选，提示先添加方案。
- 节点可折叠（▾/▸），折叠态保留计数徽标；默认全展开。
- 每个节点尾部"＋ 添加方案"，树底部"＋ 添加节点"；行内点击文本就地编辑（Input 回车保存 / Esc 取消）。
- 排序：同级内上移/下移（第一批），拖拽后置；方案不支持跨节点移动（第一批，避免复杂度）。
- 移动端：同一树形结构天然适配，无需降级布局。
- 深度约束：**固定两级**（节点→方案）。数据模型用 parent_id 自引用，未来放开多级只需改服务层校验，不改表。

## 3. 数据模型

新表 `app.plan_nodes`（手写迁移 `0024_plan_nodes.sql`，同步 `meta/_journal.json`）：

```sql
CREATE TABLE app.plan_nodes (
  id          serial PRIMARY KEY,
  project_id  uuid NOT NULL REFERENCES app.projects(id) ON DELETE RESTRICT,
  item_id     int  NOT NULL REFERENCES app.items(id) ON DELETE CASCADE,
  parent_id   int  REFERENCES app.plan_nodes(id) ON DELETE CASCADE,  -- null=节点；非null=方案
  kind        text NOT NULL CHECK (kind IN ('node','plan')),
  title       text NOT NULL,             -- 节点标题 / 方案文本，≤200 字
  position    int  NOT NULL,             -- 同级内排序
  done        boolean NOT NULL DEFAULT false,   -- 仅方案行有意义；节点完成态读取时推导
  done_at     timestamptz,               -- 方案最近一次勾选时间；取消置 null
  created_by  text REFERENCES auth.user(id) ON DELETE SET NULL,
  updated_by  text REFERENCES auth.user(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL,
  updated_at  timestamptz NOT NULL,
  CHECK ((kind='node' AND parent_id IS NULL) OR (kind='plan' AND parent_id IS NOT NULL))
);
CREATE INDEX plan_nodes_project_item_idx ON app.plan_nodes (project_id, item_id, position);
```

- RLS：同其他业务表 `project_id = app.project_id`，迁移内写 policy。
- **为什么不用 JSON blob 列**（用户提的"markdown 样式的 json"）：整树存一个 JSON 列时，① 单条方案的完成时间/操作者要靠应用层拼补丁，并发编辑互相覆盖；② 无法用 SQL 聚合进度（列表页徽标、周回顾统计）；③ 留痕 diff 要整树比对。结构化行 + parent_id 与现有表完全同构，而 **API 返回的就是 JSON 树**，前端解析渲染——用户要的"json 解析"体验不变，只是持久化更稳。
- `items.goal` 保留为"整体完成标准"；存量"有 goal 无树"时提供"把预期结果转为第一个节点"引导。
- 共享类型：

```ts
export interface PlanNode {           // 树节点（节点或方案）
  id: number; itemId: number; parentId: number | null;
  kind: "node" | "plan";
  title: string; position: number;
  done: boolean; doneAt: number | null;      // 节点行：done=推导值
  createdBy: Actor | null; updatedBy: Actor | null;
  createdAt: number; updatedAt: number;
  children?: PlanNode[];                     // 仅节点行，API 组装
}
// Item 摘要附 planTotal / planDone（方案口径计数，列表徽标用）
```

## 4. 变化留痕（树变化 → 执行记录）

`logs` 加两列（同一迁移）：`plan_node_id int REFERENCES app.plan_nodes(id) ON DELETE SET NULL`、`kind text NOT NULL DEFAULT 'manual'`（`manual | node`）。

白名单自动日志（kind=node，与写操作同事务）：

| 动作 | 日志内容 |
|---|---|
| 勾选方案 | `✔ 完成方案「{title}」（节点「{parent}」）` |
| 取消方案 | `↩ 取消完成方案「{title}」（…原因可选不填）` |
| 节点全部方案完成（推导触发） | `✔ 节点「{title}」全部方案完成` |
| 点节点复选框批量勾选 | `✔ 批量完成节点「{title}」的 N 条方案` |
| 新增节点/方案 | `＋ 新增节点「…」` / `＋ 新增方案「…」（节点「…」）` |
| 删除节点/方案 | `－ 删除节点「…」` / `－ 删除方案「…」` |
| 方案文本实质变更 | `✎ 调整方案「{旧前30字}」→「{新前30字}」` |
| 错别字级小改 / 排序 | 不写日志（防刷屏） |

- 自动日志不可编辑、不可删除（审计流水）；执行记录列表加"节点"标签与 全部/手动/节点 筛选。
- `created_by = app.user_id`，沿用操作者归属体系。

## 5. 状态与规则

- 树的增删改、勾选：仅 `plan`/`doing` 且未归档；`done`/归档封存。
- 不强制建树才能开始执行；`plan` 且零节点给引导文案。
- 进度口径统一为**方案**：`planDone / planTotal`；节点计数徽标 `2/3` 为子方案口径。
- **全勾 ≠ 自动完成**：完成仍必须经 C 检查。全部方案勾选时抽屉高亮推荐"达成"，预填实际结果"全部 N 条方案已完成"。
- 有未完成方案也可提交检查（未达成常见场景），抽屉黄条按节点分组列出未完成方案。
- 删除节点级联删其方案（DB CASCADE），日志留删除记录；已勾选方案被删除不回滚节点推导态。

## 6. C 检查抽屉

- 主区左栏：P「方案与节点」分支树（goal 收为树上方一行浅色副标题）；A 改进项卡片原位。
- 主区右栏：D 执行记录——**新增输入框置于面板顶部**（用户要求：先记录后回看），放大为多行（min-height ≈ 96px，可拉伸），右下角“记录”按钮，支持 Ctrl+Enter 提交；其下是筛选 chips 与流水列表。
- C 移入右侧 Drawer，入口=Steps"检查"步 / 页头"提交检查" / `#check`。
- 抽屉内容：① 对照区（goal + 方案进度条 + 未完成方案按节点分组清单）② 现有 ReviewForm（字段不动）③ 历史检查 Collapse。
- 移动端全屏抽屉；达成提交后关抽屉、Steps 走到完成；`done` 状态只读打开。

## 7. API

```
GET    /api/items/:id/plan-tree                 返回 JSON 树（节点含 children，position 升序）
POST   /api/items/:id/plan-nodes                { kind:'node'|'plan', parentId?, title }
PATCH  /api/items/:id/plan-nodes/:nodeId        { title?, done? }   done 仅方案行；节点行 done=批量开关
DELETE /api/items/:id/plan-nodes/:nodeId        节点级联删方案
POST   /api/items/:id/plan-nodes/reorder        { parentId: number|null, orderedIds: number[] }  同级重排
```

- 全部走 `pdca_app` + RLS；状态校验集中在新建 `plan-node-service.ts`（违规 409）。
- 写端点返回 `{ tree, logs }`（本次自动日志），前端乐观更新。
- `GET /api/items`、dashboard 条目附 `planTotal/planDone`；`GET /api/export` 增加 `planNodes` 数组。

## 8. 前端组件与护栏

- `PlanTree.tsx`：分支树渲染 + 行内编辑 + 勾选 + 折叠 + 悬停操作 + 同级排序（≤400 行；编辑态子组件可拆 `PlanRowEditor.tsx`）。
- `CheckDrawer.tsx`：对照区 + ReviewForm 复用 + 历史检查。
- `ItemDetailPage.tsx`：P 卡片→PlanTree，C 卡片→抽屉入口。
- `LogList.tsx`：kind 标签/筛选；`lib/cache.ts` 增 `["plan-tree", id]` 失效键；`api/client.ts` 增 plan-tree 方法。

## 9. 周回顾 / 今日联动（第二批可选）

- 列表行尾 `4/7` 方案进度徽标；周回顾"需收口"附加 `stalledPlan` 原因（有未勾方案且 7 天无日志）。第一批不做。

## 10. 替代方案与取舍

| 方案 | 结论 |
|---|---|
| 整树存 items 上的 JSON 列（markdown 样式 blob） | 否：单条审计/并发/SQL 聚合都吃亏；改用 parent_id 行存储，API 仍返回 JSON 树（见 §3）。 |
| 节点、方案分两张表 | 否：两级同构字段几乎一致，单表 + kind + parent_id 更省迁移与代码，未来放开多级零改表。 |
| 每个方案生成子事项 | 否：污染事项列表与统计，破坏"事项=一个 PDCA 循环"。 |
| 任意深度树（第一批） | 否：两级覆盖"分几步×每步做什么"，任意深度的拖拽/跨级移动/推导复杂度陡增；表结构已预留。 |
| 自动日志记录一切编辑 | 否：白名单防刷屏（§4）。 |

## 11. 实施切片与验证

1. **S1 数据与后端**：迁移 0024（plan_nodes + logs 两列 + RLS）→ shared 类型 → plan-node-service + 路由 → 单测（勾选/批量/推导/级联删除/状态封禁/留痕）→ `npm run verify`。
2. **S2 前端树与留痕**：PlanTree + 日志 kind 展示/筛选 → e2e"建节点→加方案→勾选→节点推导完成→日志出现"。
3. **S3 检查抽屉**：CheckDrawer + 布局调整 → 现有 7 条 e2e 回归 + 新增抽屉链路。
4. **S4 文档**：README/AGENT.md 同步。

风险：详情页改版影响 e2e 选择器（S3 单独提交，用 role/aria）；共享项目并发编辑 last-write-wins + updatedBy + 调整日志旧值摘要；存量 goal 不强迁。

## 12. 待确认决策点

1. 两级树（节点→方案）第一批够用？任意深度后置。（本稿：够用）
2. 持久化用结构化行而非 JSON blob，API 返回 JSON 树——接受？（本稿：推荐行存储）
3. `goal` 保留为整体完成标准。（本稿：保留）
4. 节点复选框=批量开关全部子方案，节点完成态纯推导、不可单独勾。（本稿：是）
5. 自动日志白名单与"调整方案记旧值前 30 字"共享可见。（本稿：可接受）
6. 排序第一批上移/下移，拖拽与跨节点移动后置。（本稿：同意）
