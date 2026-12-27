/* Static, dependency-free prototype for the redesigned PDCA workspace. */

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const esc = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

const icon = (name, className = "") =>
  `<svg class="icon ${className}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

const PEOPLE = {
  zheng: { name: "郑豪", initial: "郑", tone: "indigo" },
  lin: { name: "林夏", initial: "林", tone: "teal" },
  chen: { name: "陈墨", initial: "陈", tone: "amber" },
  zhou: { name: "周宁", initial: "周", tone: "rose" },
};

const STATUS = {
  on_track: { label: "正常推进", tone: "green" },
  caution: { label: "需要关注", tone: "amber" },
  off_track: { label: "已偏离", tone: "red" },
  achieved: { label: "已达成", tone: "blue" },
};

const WORK_STATUS = {
  done: { label: "已完成", tone: "slate" },
  doing: { label: "进行中", tone: "indigo" },
  todo: { label: "待开始", tone: "slate" },
};

function avatar(personKey) {
  const person = PEOPLE[personKey];
  return `<span class="avatar avatar--${person.tone}" title="${esc(person.name)}">${person.initial}</span>`;
}

function statusPill(status) {
  const meta = STATUS[status] ?? STATUS.on_track;
  return `<span class="status-pill tone-${meta.tone}">${meta.label}</span>`;
}

function owner(personKey) {
  const person = PEOPLE[personKey];
  return `<span class="owner">${avatar(personKey)}<span>${esc(person.name)}</span></span>`;
}

function progress(value, tone = "") {
  return `<div class="progress-track"><span class="progress-fill ${tone}" style="width:${Math.max(0, Math.min(100, value))}%"></span></div>`;
}

/* ------------------------------ content ------------------------------ */

const objectives = [
  {
    id: "o1",
    title: "把客户交付周期缩短 20%",
    description: "让标准交付从立项到验收的平均周期降到 11.2 天以内，同时守住首次验收通过率。",
    status: "on_track",
    owner: "zheng",
    reviewer: "lin",
    due: "12月31日",
    cadence: "每周五",
    nextCheck: "明天",
    nextCheckFull: "12月27日 周五",
    successCriteria: "标准交付项目从立项到验收的平均周期 ≤ 11.2 天，且首次验收通过率不低于 95%。",
    metric: {
      name: "平均交付周期",
      current: "12.5 天",
      target: "≤ 11.2 天",
      baseline: "14 天",
      progress: 54,
      note: "已完成 54%",
    },
    checks: [
      {
        status: "on_track",
        date: "12月24日",
        time: "10:20",
        author: "zheng",
        result: "交付流程盘点完成，新工作台已上线 3/5 项核心任务；3 个审批节点合并为 2 个。",
        blockers: "合同系统接口排期延后一周，需要采购协助。",
        next: "完成合同系统联调，并启动 2 个试点项目的交付团队培训。",
        decision: "继续推进",
        createdTask: "确认合同系统联调排期",
      },
      {
        status: "on_track",
        date: "12月17日",
        time: "09:40",
        author: "zheng",
        result: "选定了两个试点项目，完成现状访谈。",
        blockers: "暂未发现新的阻塞。",
        next: "输出新交付模板并迁移历史模板。",
        decision: "继续推进",
        createdTask: "迁移历史交付模板",
      },
      {
        status: "caution",
        date: "12月10日",
        time: "16:15",
        author: "lin",
        result: "流程梳理比计划晚 3 天，主要耗时在历史模板清理。",
        blockers: "历史模板缺少统一字段，需要产品协助定义。",
        next: "先完成模板迁移，再进入试点。",
        decision: "调整计划",
      },
    ],
  },
  {
    id: "o2",
    title: "把上线回滚时间控制在 15 分钟内",
    description: "关键服务发生异常时，15 分钟内完成可验证的回滚，并保留完整的操作记录。",
    status: "caution",
    owner: "lin",
    reviewer: "chen",
    due: "1月15日",
    cadence: "每周三",
    nextCheck: "今天",
    nextCheckFull: "今天 · 12月26日",
    successCriteria: "关键服务上线后的平均回滚耗时 ≤ 15 分钟，且每季度至少完成 2 次全链路回滚演练。",
    metric: {
      name: "平均回滚耗时",
      current: "22 分钟",
      target: "≤ 15 分钟",
      baseline: "35 分钟",
      progress: 65,
      note: "已完成 65%",
    },
    checks: [
      {
        status: "caution",
        date: "12月24日",
        time: "16:10",
        author: "lin",
        result: "监控告警已覆盖核心服务，但数据库切换脚本还没有完成演练；按当前进度，月底前完成首次全链路演练有风险。",
        blockers: "数据库切换脚本依赖运维窗口，本周只有周四晚上可用。",
        next: "补齐数据库切换脚本并安排全链路演练；如果窗口不足，调整一次检查。",
        decision: "继续推进",
        createdTask: "补齐数据库回滚演练脚本",
      },
      {
        status: "on_track",
        date: "12月17日",
        time: "11:00",
        author: "chen",
        result: "已完成 3 个核心服务的告警补齐。",
        blockers: "暂无。",
        next: "继续编写数据库回滚脚本。",
        decision: "继续推进",
      },
    ],
  },
  {
    id: "o3",
    title: "Q4 客户培训满意度达到 4.5 分",
    description: "面向 Q4 新签客户的两场培训，平均满意度不低于 4.5 / 5，并把高频问题沉淀为材料。",
    status: "on_track",
    owner: "zhou",
    reviewer: "zheng",
    due: "1月10日",
    cadence: "每两周",
    nextCheck: "1月3日",
    nextCheckFull: "1月3日 周六",
    successCriteria: "Q4 两场客户培训的平均满意度 ≥ 4.5 分，80% 以上的高频问题进入可复用 FAQ。",
    metric: {
      name: "培训满意度",
      current: "4.3 分",
      target: "≥ 4.5 分",
      baseline: "4.0 分",
      progress: 60,
      note: "已完成 60%",
    },
    checks: [
      {
        status: "on_track",
        date: "12月23日",
        time: "09:30",
        author: "zhou",
        result: "两场培训已完成，平均满意度 4.3 / 5；两条改进意见已加入 FAQ。",
        blockers: "暂无。",
        next: "把 FAQ 整理成可复用材料，并在下一场培训前复训一次。",
        decision: "继续推进",
        createdTask: "整理客户培训 FAQ",
      },
      {
        status: "on_track",
        date: "12月12日",
        time: "17:00",
        author: "zhou",
        result: "第一场培训完成，满意度 4.4 / 5。",
        blockers: "暂无。",
        next: "完成第二场培训。",
        decision: "继续推进",
      },
    ],
  },
  {
    id: "o4",
    title: "把新员工上手时间缩短到 3 天",
    description: "用统一的入职路径和带教清单，让新同学 3 天内独立完成第一项交付。",
    status: "achieved",
    owner: "lin",
    reviewer: "zheng",
    due: "12月18日",
    cadence: "已关闭",
    nextCheck: "",
    nextCheckFull: "",
    successCriteria: "新入职同学在 3 个工作日内独立完成第一项交付，且无需交付经理额外补课。",
    metric: {
      name: "上手时间",
      current: "2.8 天",
      target: "≤ 3 天",
      baseline: "6 天",
      progress: 100,
      note: "已达成",
    },
    checks: [
      {
        status: "achieved",
        date: "12月18日",
        time: "17:20",
        author: "lin",
        result: "12 月入职的 3 位同学都在 3 天内完成了首项交付，目标达成。",
        blockers: "无。",
        next: "把上手路径沉淀为团队标准。",
        decision: "完成并复盘",
      },
    ],
  },
];

const taskTrees = {
  o1: [
    {
      id: "a",
      title: "完成交付流程现状盘点",
      owner: "lin",
      due: "12-08",
      status: "done",
      children: [
        { id: "a1", title: "访谈 6 位交付经理和项目经理", owner: "lin", due: "12-02", status: "done" },
        { id: "a2", title: "梳理当前交付流程与审批节点", owner: "zheng", due: "12-05", status: "done" },
        { id: "a3", title: "确认 3 个主要延误原因", owner: "lin", due: "12-08", status: "done" },
      ],
    },
    {
      id: "b",
      title: "设计并上线新的交付工作台",
      owner: "zheng",
      due: "12-27",
      status: "doing",
      children: [
        { id: "b1", title: "梳理交付物与审批节点", owner: "lin", due: "12-09", status: "done" },
        { id: "b2", title: "搭建客户交付看板", owner: "zheng", due: "12-15", status: "done" },
        { id: "b3", title: "迁移历史交付模板", owner: "zhou", due: "12-19", status: "done" },
        { id: "b4", title: "联调合同、工单与回款系统", owner: "chen", due: "12-27", status: "doing", tag: "2 条评论" },
        { id: "b5", title: "编写交付操作手册", owner: "zhou", due: "12-29", status: "todo" },
      ],
    },
    {
      id: "c",
      title: "试点运行与交接",
      owner: "lin",
      due: "12-31",
      status: "doing",
      children: [
        { id: "c1", title: "确定 2 个试点项目", owner: "lin", due: "12-10", status: "done" },
        { id: "c2", title: "制定试点上线清单", owner: "zhou", due: "12-16", status: "done" },
        { id: "c3", title: "完成交付团队第一轮培训", owner: "zheng", due: "12-19", status: "done" },
        { id: "c4", title: "在试点项目运行并收集反馈", owner: "lin", due: "12-31", status: "doing", tag: "刚刚更新" },
      ],
    },
  ],
  o2: [
    {
      id: "r1",
      title: "梳理回滚链路与依赖",
      owner: "lin",
      due: "12-12",
      status: "done",
      children: [
        { id: "r1a", title: "确认关键服务与数据依赖", owner: "chen", due: "12-05", status: "done" },
        { id: "r1b", title: "梳理数据库切换步骤", owner: "lin", due: "12-10", status: "done" },
      ],
    },
    {
      id: "r2",
      title: "补齐回滚演练与监控",
      owner: "chen",
      due: "01-05",
      status: "doing",
      children: [
        { id: "r2a", title: "补齐核心服务告警", owner: "chen", due: "12-18", status: "done" },
        { id: "r2b", title: "编写数据库切换脚本", owner: "lin", due: "12-29", status: "doing", tag: "依赖运维窗口" },
        { id: "r2c", title: "完成首次全链路演练", owner: "chen", due: "01-05", status: "todo" },
      ],
    },
    {
      id: "r3",
      title: "完成预案评审与交接",
      owner: "lin",
      due: "01-10",
      status: "todo",
      children: [
        { id: "r3a", title: "更新应急手册", owner: "chen", due: "12-20", status: "done" },
        { id: "r3b", title: "组织上线前演练评审", owner: "lin", due: "01-10", status: "todo" },
      ],
    },
  ],
  o3: [
    {
      id: "t1",
      title: "完成两场客户培训",
      owner: "zhou",
      due: "12-20",
      status: "done",
      children: [
        { id: "t1a", title: "准备培训材料", owner: "zhou", due: "12-08", status: "done" },
        { id: "t1b", title: "完成第一场培训", owner: "zhou", due: "12-12", status: "done" },
        { id: "t1c", title: "完成第二场培训", owner: "zhou", due: "12-19", status: "done" },
      ],
    },
    {
      id: "t2",
      title: "收集反馈并改进培训内容",
      owner: "zhou",
      due: "01-03",
      status: "doing",
      children: [
        { id: "t2a", title: "整理满意度问卷", owner: "zhou", due: "12-20", status: "done" },
        { id: "t2b", title: "补充 FAQ 和常见问题清单", owner: "zhou", due: "12-30", status: "doing" },
        { id: "t2c", title: "复训与回访", owner: "lin", due: "01-05", status: "todo" },
      ],
    },
  ],
  o4: [
    {
      id: "u1",
      title: "建立 3 天上手路径",
      owner: "lin",
      due: "12-08",
      status: "done",
      children: [
        { id: "u1a", title: "整理第一周必读与必做清单", owner: "lin", due: "12-03", status: "done" },
        { id: "u1b", title: "配置新人演示环境", owner: "zheng", due: "12-05", status: "done" },
      ],
    },
    {
      id: "u2",
      title: "完成首轮带教验证",
      owner: "lin",
      due: "12-18",
      status: "done",
      children: [
        { id: "u2a", title: "安排 3 位新同学结对带教", owner: "lin", due: "12-10", status: "done" },
        { id: "u2b", title: "复盘首项交付并修正路径", owner: "lin", due: "12-18", status: "done" },
      ],
    },
  ],
};

const doneFollowUps = [];

function getObjective(id) {
  return objectives.find((item) => item.id === id) ?? objectives[0];
}

function latestCheck(objective) {
  return objective.checks?.[0] ?? null;
}

function allTasksOf(objectiveId) {
  const roots = taskTrees[objectiveId] ?? [];
  const rows = [];
  for (const root of roots) {
    rows.push({ ...root, parentId: null, isRoot: true });
    for (const child of root.children ?? []) {
      rows.push({ ...child, parentId: root.id, isRoot: false });
    }
  }
  return rows;
}

function taskStats(objectiveId) {
  const rows = allTasksOf(objectiveId);
  return {
    total: rows.length,
    done: rows.filter((row) => row.status === "done").length,
  };
}

function childStats(task) {
  const children = task.children ?? [];
  return { done: children.filter((child) => child.status === "done").length, total: children.length };
}

function findTask(objectiveId, taskId) {
  return allTasksOf(objectiveId).find((task) => task.id === taskId);
}

const objectiveFollowUps = [
  { id: "f1", title: "确认合同系统联调排期", owner: "zheng", due: "12-27", objectiveId: "o1" },
  { id: "f2", title: "补齐数据库回滚演练脚本", owner: "lin", due: "12-29", objectiveId: "o2" },
  { id: "f3", title: "整理客户培训 FAQ", owner: "zhou", due: "12-29", objectiveId: "o3" },
];

/* ------------------------------ shared html ------------------------------ */

function statusMetaLine(objective) {
  return `<div class="detail-tags">
    ${statusPill(objective.status)}
    <span class="plain-tag">${icon("calendar")} ${objective.status === "achieved" ? "已于 12月18日关闭" : `下次检查 ${esc(objective.nextCheckFull)}`}</span>
  </div>`;
}

function criteriaCard(objective) {
  const ownerPerson = PEOPLE[objective.owner];
  const reviewer = PEOPLE[objective.reviewer];
  const status = objective.status;
  const progressTone = status === "caution" ? "tone-fill-amber" : status === "achieved" ? "tone-fill-green" : "";
  return `<section class="card criteria-card">
    <div class="criteria-main">
      <div class="eyebrow">成功标准</div>
      <p class="criteria-text">${esc(objective.successCriteria)}</p>
    </div>
    <div class="criteria-divider"></div>
    <div class="criteria-stats">
      <div class="criteria-stat"><span>目标值</span><strong>${esc(objective.metric.target)}</strong></div>
      <div class="criteria-stat"><span>当前</span><strong>${esc(objective.metric.current)}</strong></div>
      <div class="criteria-stat"><span>检查节奏</span><strong>${esc(objective.cadence)}</strong></div>
    </div>
    <div class="criteria-divider"></div>
    <div class="criteria-people">
      <div class="criteria-person">${avatar(objective.owner)}<span><small>负责人</small><strong>${esc(ownerPerson.name)}</strong></span></div>
      <div class="criteria-person">${avatar(objective.reviewer)}<span><small>审核人</small><strong>${esc(reviewer.name)}</strong></span></div>
    </div>
    <span hidden>${progressTone}</span>
  </section>`;
}

function latestCheckCard(objective) {
  const check = latestCheck(objective);
  if (!check) return "";
  return `<section class="card side-card">
    <div class="side-card__head"><span class="eyebrow">最近检查</span>${statusPill(check.status)}</div>
    <div class="side-card__meta">${avatar(check.author)}<span><strong>${esc(PEOPLE[check.author].name)}</strong> · ${esc(check.date)} ${esc(check.time ?? "")}</span></div>
    <blockquote>${esc(check.result)}</blockquote>
    <div class="side-card__foot"><span>${objective.status === "achieved" ? "已关闭" : "下一次检查"}</span><strong>${objective.status === "achieved" ? "12月18日" : esc(objective.nextCheckFull)}</strong></div>
    <button class="side-link" data-tab="checks" data-objective-id="${objective.id}">查看全部 ${objective.checks.length} 次检查 ${icon("arrow-right")}</button>
  </section>`;
}

function metricSideCard(objective) {
  return `<section class="card side-card">
    <div class="eyebrow">关键结果</div>
    <div class="metric-side__name">${esc(objective.metric.name)}</div>
    <div class="metric-side__value"><strong>${esc(objective.metric.current)}</strong><span>目标 ${esc(objective.metric.target)}</span></div>
    ${progress(objective.metric.progress, objective.status === "caution" ? "tone-fill-amber" : objective.status === "achieved" ? "tone-fill-green" : "")}
    <div class="metric-side__target"><span>基线 ${esc(objective.metric.baseline)}</span><span>${esc(objective.metric.note)}</span></div>
  </section>`;
}

function recentActivityCard(objective) {
  const people = ["zheng", "chen", "lin"];
  return `<section class="card side-card">
    <div class="side-card__head"><h3>最近动态</h3><button class="icon-button icon-button--quiet" data-action="toast" data-message="原型：更多动态">${icon("more")}</button></div>
    <div class="activity-mini">
      <div class="activity-mini__item"><span class="activity-ico indigo">${icon("message")}</span><p><strong>郑豪</strong> 评论了试点范围<small>2 小时前</small></p></div>
      <div class="activity-mini__item"><span class="activity-ico amber">${icon("clock")}</span><p><strong>陈墨</strong> 记录了 90 分钟工时<small>昨天 17:40</small></p></div>
      <div class="activity-mini__item"><span class="activity-ico green">${icon("check-circle")}</span><p><strong>林夏</strong> 完成了「迁移历史交付模板」<small>12月19日</small></p></div>
    </div>
    <span hidden>${people.join("")}</span>
    <div class="side-card__foot"><span>本目标共有 18 条动态</span><button class="side-link" style="margin-top:0" data-tab="activity" data-objective-id="${objective.id}">查看全部 ${icon("arrow-right")}</button></div>
  </section>`;
}

/* ------------------------------ objective list ------------------------------ */

function renderObjectives() {
  const active = objectives.filter((objective) => objective.status !== "achieved");
  const caution = objectives.filter((objective) => objective.status === "caution");
  const done = objectives.filter((objective) => objective.status === "achieved");
  const waiting = objectives.filter((objective) => ["今天", "明天"].includes(objective.nextCheck));

  const cards = objectives
    .map((objective) => {
      const stats = taskStats(objective.id);
      const tone = objective.status === "caution" ? "tone-fill-amber" : objective.status === "achieved" ? "tone-fill-green" : "";
      return `<article class="card objective-card ${objective.status === "achieved" ? "is-done" : ""}" data-open-objective="${objective.id}" tabindex="0" role="button" aria-label="打开目标：${esc(objective.title)}">
        <div class="objective-card__top">
          <div class="objective-card__meta">${statusPill(objective.status)}</div>
          <span class="plain-tag">${icon("calendar")} ${esc(objective.cadence)}</span>
        </div>
        <h2>${esc(objective.title)}</h2>
        <p class="objective-desc">${esc(objective.description)}</p>
        <div class="metric-box">
          <div class="metric-box__label"><span>关键结果</span><strong>${esc(objective.metric.name)}</strong></div>
          <div class="metric-values"><strong>${esc(objective.metric.current)}</strong><span class="arrow">→</span><span class="target">${esc(objective.metric.target)}</span></div>
          <div class="metric-bar">${progress(objective.metric.progress, tone)}<span>${esc(objective.metric.note)}</span></div>
        </div>
        <div class="objective-card__footer">
          ${owner(objective.owner)}
          <div class="fact-list">
            <span>${icon("tasks")} ${stats.done} / ${stats.total} 任务</span>
            <span>${icon("clock")} ${objective.status === "achieved" ? "已关闭" : `截止 ${esc(objective.due)}`}</span>
          </div>
        </div>
      </article>`;
    })
    .join("");

  return `<div class="page">
    <div class="page-heading">
      <div>
        <div class="eyebrow">目标 · Objectives</div>
        <h1>我们要达成什么</h1>
        <p class="page-subtitle">先对齐结果，再把工作拆成任务；用检查决定下一步，而不是把进度留给猜测。</p>
      </div>
      <div class="heading-actions">
        <button class="search-field" data-action="toast" data-message="原型：搜索目标">${icon("search")}<span>搜索目标…</span></button>
        <button class="btn btn--primary" data-action="toast" data-message="原型：新建目标">${icon("plus")} 新建目标</button>
      </div>
    </div>

    <div class="filter-bar">
      <button class="filter-chip is-active">全部 <b>${objectives.length}</b></button>
      <button class="filter-chip">进行中 <b>${active.length}</b></button>
      <button class="filter-chip">需要关注 <b>${caution.length}</b></button>
      <button class="filter-chip">已完成 <b>${done.length}</b></button>
      <span class="filter-note">${icon("bell")} ${waiting.length} 个目标等待检查</span>
    </div>

    <div class="objective-grid">${cards}</div>
  </div>`;
}

/* ------------------------------ objectives detail ------------------------------ */

function renderTaskRow(objectiveId, task, isChild = false, rootStatus = null) {
  const expanded = state.expanded.has(`${objectiveId}:${task.id}`);
  const hasChildren = Boolean(task.children?.length);
  const isDone = task.status === "done";
  const isDoing = task.status === "doing";
  const checkGlyph = isDone ? icon("check") : isDoing ? `<span style="width:6px;height:6px;border-radius:50%;background:currentColor"></span>` : "";
  const stats = hasChildren ? childStats(task) : null;
  const dueSoon = task.due === "12-27" && objectiveId === "o1";
  const title = esc(task.title);
  const meta = `<div class="task-meta">
      <span class="task-owner">${avatar(task.owner)}<span>${esc(PEOPLE[task.owner].name)}</span></span>
      <span class="task-due ${isDone ? "is-done" : dueSoon ? "is-soon" : ""}">${esc(task.due)}</span>
      ${isChild ? `<span class="task-tag ${isDoing ? "task-tag--progress" : ""}">${task.tag ?? WORK_STATUS[task.status].label}</span>` : `<span class="task-progress-text">${stats ? `${stats.done}/${stats.total}` : ""}</span>`}
      <button class="task-menu" type="button" aria-label="任务菜单" data-action="toast" data-message="原型：任务菜单">${icon("more")}</button>
    </div>`;

  if (!isChild && hasChildren) {
    const childRows = task.children
      .map((child) => renderTaskRow(objectiveId, child, true, task.status))
      .join("");
    return `<div class="task-block">
      <div class="task-row task-row--root ${isDone ? "task-row--done" : ""} ${isDoing ? "task-row--doing" : ""}">
        <button class="task-caret ${expanded ? "is-open" : ""}" type="button" data-toggle-task="${objectiveId}:${task.id}" aria-label="${expanded ? "收起子任务" : "展开子任务"}">${icon("chevron-right")}</button>
        <span class="task-check task-check--${task.status}">${checkGlyph}</span>
        <span class="task-title">${title}</span>
        ${meta}
      </div>
      ${expanded ? `<div class="task-children">${childRows}</div>` : ""}
    </div>`;
  }

  return `<div class="task-row ${isChild ? "task-row--child" : "task-row--root"} ${isDone ? "task-row--done" : ""} ${isDoing ? "task-row--doing" : ""}">
    ${isChild ? `<span class="task-caret is-placeholder"></span>` : `<button class="task-caret is-placeholder" tabindex="-1" aria-hidden="true"></button>`}
    <span class="task-check task-check--${task.status}">${checkGlyph}</span>
    <span class="task-title">${title}</span>
    ${meta}
  </div>`;
}

function renderTasksTab(objective) {
  const roots = taskTrees[objective.id] ?? [];
  const stats = taskStats(objective.id);
  const pct = stats.total ? Math.round((stats.done / stats.total) * 100) : 0;
  const rows = roots.map((root) => renderTaskRow(objective.id, root)).join("");

  return `<div class="detail-grid">
    <div class="main-column">
      <section class="card task-card">
        <div class="task-card__head">
          <div>
            <div class="eyebrow">工作拆解</div>
            <h2>任务</h2>
          </div>
          <div class="task-card__tools">
            <div class="view-switch"><button class="is-active">列表</button><button data-action="toast" data-message="原型：看板视图">看板</button></div>
            <button class="btn btn--small" data-action="toast" data-message="原型：添加任务">${icon("plus")} 添加任务</button>
          </div>
        </div>
        <div class="task-overall">
          ${progress(pct)}
          <span>${stats.done} / ${stats.total} 已完成</span>
        </div>
        <div class="task-tree">${rows || `<div class="task-empty">还没有任务。</div>`}</div>
        <button class="task-add-row" data-action="toast" data-message="原型：添加任务">${icon("plus")} 添加任务，或给现有任务添加子任务</button>
      </section>
    </div>
    <aside class="side-stack">
      ${latestCheckCard(objective)}
      ${metricSideCard(objective)}
      ${recentActivityCard(objective)}
    </aside>
  </div>`;
}

function renderCheckinCard(objective, check, index) {
  const createdTask = check.createdTask;
  return `<article class="card checkin-card ${index === 0 ? "checkin-card--latest" : ""}">
    <div class="checkin-card__top">
      <div class="detail-tags">${statusPill(check.status)}<span class="faint" style="font-size:10.5px">${esc(check.date)} ${esc(check.time ?? "")}</span></div>
      <span class="checkin-card__by">${avatar(check.author)}<span><strong>${esc(PEOPLE[check.author].name)}</strong> · 检查人</span></span>
    </div>
    <p class="checkin-result">${esc(check.result)}</p>
    <div class="checkin-field-grid">
      ${check.blockers ? `<div class="checkin-field"><span>障碍 / 需要支持</span><p>${esc(check.blockers)}</p></div>` : ""}
      ${check.next ? `<div class="checkin-field"><span>下一步</span><p>${esc(check.next)}</p></div>` : ""}
    </div>
    <div class="checkin-decision">
      <span class="decision-badge">${icon("check")} ${esc(check.decision)}</span>
      ${createdTask ? `<span class="checkin-created">${icon("tasks")} 已创建任务「${esc(createdTask)}」</span>` : ""}
    </div>
  </article>`;
}

function renderChecksTab(objective) {
  const checks = objective.checks ?? [];
  return `<div class="detail-grid">
    <div class="main-column">
      <div class="checkin-list">${checks.map((check, index) => renderCheckinCard(objective, check, index)).join("")}</div>
    </div>
    <aside class="side-stack">
      ${metricSideCard(objective)}
      <section class="card side-card">
        <div class="side-card__head"><h3>检查的作用</h3></div>
        <p class="side-card__line">检查不是汇报。先对照成功标准，写下实际结果；然后决定继续、调整、完成或终止。</p>
        <div class="side-card__foot"><span>下一步可以直接变成一个任务</span><strong>不再单独建“改进项”</strong></div>
      </section>
    </aside>
  </div>`;
}

const activitiesByObjective = {
  o1: [
    { type: "comment", person: "zheng", time: "2 小时前", text: "试点范围先控制在两个项目，周五前收集第一轮反馈。合同系统联调如果有风险，我们再决定是否调整本周检查。", sub: "3 条回复" },
    { type: "worklog", person: "chen", time: "昨天 17:40", text: "排查合同系统接口", sub: "记录 90 分钟 · 联调合同、工单与回款系统" },
    { type: "system", person: "chen", time: "昨天 15:20", text: "将「联调合同、工单与回款系统」移到「进行中」" },
    { type: "comment", person: "lin", time: "12月24日 15:05", text: "模板迁移完成，历史模板已归档。操作手册我明天开始写。", sub: "1 条回复" },
    { type: "checkin", person: "zheng", time: "12月24日 10:20", text: "提交检查 · 正常推进", sub: "实际结果：流程盘点完成，新工作台已上线 3/5 项核心任务。" },
    { type: "system", person: "zheng", time: "12月24日 10:20", text: "创建检查「第 3 次检查」，目标状态更新为「正常推进」" },
    { type: "system", person: "lin", time: "12月19日 11:12", text: "完成「迁移历史交付模板」" },
  ],
  o2: [
    { type: "comment", person: "chen", time: "昨天 14:05", text: "数据库切换脚本已写完，等周四晚上的运维窗口做首次演练。", sub: "1 条回复" },
    { type: "worklog", person: "chen", time: "昨天 11:30", text: "梳理数据库回滚步骤", sub: "记录 75 分钟 · 编写数据库切换脚本" },
    { type: "checkin", person: "lin", time: "12月24日 16:10", text: "提交检查 · 需要关注", sub: "实际结果：核心服务告警已覆盖，数据库切换脚本还没有完成演练。" },
    { type: "system", person: "chen", time: "12月18日 10:05", text: "完成「补齐核心服务告警」" },
  ],
  o3: [
    { type: "comment", person: "zhou", time: "12月23日 09:40", text: "高频问题已经整理到 FAQ 里，下一场培训前再做一次复训。", sub: "2 条回复" },
    { type: "checkin", person: "zhou", time: "12月23日 09:30", text: "提交检查 · 正常推进", sub: "实际结果：两场培训已完成，平均满意度 4.3 / 5。" },
    { type: "system", person: "zhou", time: "12月20日 10:00", text: "创建后续任务「整理客户培训 FAQ」" },
  ],
  o4: [
    { type: "checkin", person: "lin", time: "12月18日 17:20", text: "完成检查 · 已达成", sub: "实际结果：3 位新同学均在 3 天内完成了首项交付。" },
    { type: "comment", person: "zheng", time: "12月18日 17:50", text: "很好的结果。把上手路径也整理成一页，放到团队标准里。", sub: "已解决" },
    { type: "system", person: "lin", time: "12月18日 17:20", text: "关闭目标并提交复盘" },
  ],
};

const ACTIVITY_TYPES = {
  comment: { label: "评论", tone: "indigo", icon: "message" },
  worklog: { label: "工时", tone: "amber", icon: "clock" },
  checkin: { label: "检查", tone: "green", icon: "check-circle" },
  system: { label: "系统", tone: "slate", icon: "activity" },
};

function renderActivityEntry(entry) {
  const meta = ACTIVITY_TYPES[entry.type];
  return `<div class="activity-entry">
    <span class="activity-ico ${meta.tone}">${icon(meta.icon)}</span>
    <div class="activity-entry__main">
      <div class="activity-entry__top"><strong>${esc(PEOPLE[entry.person].name)}</strong><span class="tag tone-${meta.tone}">${meta.label}</span><span>${esc(entry.time)}</span></div>
      <p>${esc(entry.text)}</p>
      ${entry.sub ? `<span class="activity-entry__sub">${icon(entry.type === "comment" ? "message" : "arrow-right")} ${esc(entry.sub)}</span>` : ""}
    </div>
  </div>`;
}

function renderActivityTab(objective) {
  const all = activitiesByObjective[objective.id] ?? [];
  const filter = state.activityFilter;
  const list = filter === "all" ? all : all.filter((entry) => entry.type === filter);
  const filters = [
    ["all", "全部"],
    ["comment", "评论"],
    ["worklog", "工时"],
    ["checkin", "检查"],
  ];
  return `<div class="detail-grid">
    <div class="main-column">
      <section class="card activity-card">
        <div class="activity-filter">
          ${filters.map(([value, label]) => `<button class="filter-chip ${filter === value ? "is-active" : ""}" data-activity-filter="${value}">${label}</button>`).join("")}
          <span class="filter-note">${icon("activity")} 系统事件自动生成</span>
        </div>
        <div class="activity-list">${list.map(renderActivityEntry).join("") || `<div class="empty-hint">这里还没有这一类动态。</div>`}</div>
      </section>
    </div>
    <aside class="side-stack">
      ${latestCheckCard(objective)}
      <section class="card side-card">
        <div class="side-card__head"><h3>目标上下文</h3></div>
        <div class="context-list">
          <div class="context-row"><span>所属项目</span><strong>客户交付改进</strong></div>
          <div class="context-row"><span>创建时间</span><strong>12月1日</strong></div>
          <div class="context-row"><span>截止时间</span><strong>${esc(objective.due)}</strong></div>
        </div>
        <div class="context-people">
          <div class="context-person">${avatar(objective.owner)}<span>${esc(PEOPLE[objective.owner].name)}<small>负责人</small></span></div>
          <div class="context-person">${avatar(objective.reviewer)}<span>${esc(PEOPLE[objective.reviewer].name)}<small>审核人</small></span></div>
        </div>
      </section>
    </aside>
  </div>`;
}

function renderObjectiveDetail(objective, tab) {
  const stats = taskStats(objective.id);
  const tabs = [
    ["tasks", "任务", stats.total],
    ["checks", "检查", objective.checks.length],
    ["activity", "动态", activitiesByObjective[objective.id]?.length ?? 0],
  ];
  const tabContent = tab === "checks" ? renderChecksTab(objective) : tab === "activity" ? renderActivityTab(objective) : renderTasksTab(objective);

  return `<div class="page">
    <div class="detail-topline">
      <button class="back-button" data-route="objectives">${icon("arrow-left")} 目标</button>
      <span>·</span><span>客户交付改进</span><span>·</span><span>第 2 周</span>
    </div>
    <div class="detail-heading">
      <div>
        ${statusMetaLine(objective)}
        <h1>${esc(objective.title)}</h1>
        <p>${esc(objective.description)}</p>
      </div>
      <div class="detail-actions">
        <button class="btn btn--ghost" data-action="toast" data-message="原型：更多操作">更多 ${icon("chevron-down")}</button>
        ${objective.status === "achieved" ? `<button class="btn" data-action="toast" data-message="原型：查看复盘">查看复盘</button>` : `<button class="btn btn--primary" data-open-checkin="${objective.id}">${icon("plus")} 写检查</button>`}
      </div>
    </div>
    ${criteriaCard(objective)}
    <div class="detail-tabs">
      ${tabs.map(([value, label, count]) => `<button class="detail-tab ${tab === value ? "is-active" : ""}" data-tab="${value}" data-objective-id="${objective.id}">${label}<span class="tab-count">${count}</span></button>`).join("")}
    </div>
    ${tabContent}
  </div>`;
}

/* ------------------------------ weekly ------------------------------ */

function renderWeekly() {
  const waiting = objectives.filter((objective) => ["今天", "明天"].includes(objective.nextCheck));
  const completedChecks = [
    { objective: getObjective("o2"), check: getObjective("o2").checks[0] },
    { objective: getObjective("o3"), check: getObjective("o3").checks[0] },
    { objective: getObjective("o1"), check: getObjective("o1").checks[0] },
  ];

  const statCards = [
    { icon: "clock", tone: "amber", label: "等你检查", number: waiting.length, unit: "个目标" },
    { icon: "check-circle", tone: "green", label: "本周已完成检查", number: 3, unit: "次" },
    { icon: "plus", tone: "indigo", label: "检查产生的后续任务", number: objectiveFollowUps.length, unit: "项" },
  ]
    .map(
      (stat) => `<div class="card stat-card"><span class="stat-card__icon tone-${stat.tone}">${icon(stat.icon)}</span><div class="stat-card__copy"><span>${stat.label}</span><strong>${stat.number}<small>${stat.unit}</small></strong></div></div>`,
    )
    .join("");

  const waitingRows = waiting
    .map((objective) => {
      const check = latestCheck(objective);
      return `<div class="review-row">
        <div class="review-row__main">
          <div class="review-row__title">${statusPill(objective.status)}<h3>${esc(objective.title)}</h3></div>
          <p class="review-row__desc">${esc(check?.result ?? objective.description)}</p>
          <div class="review-row__meta">${avatar(check.author)}<span>上次检查 ${esc(check.date)} · ${esc(PEOPLE[check.author].name)}</span></div>
        </div>
        <div class="review-row__action"><span class="review-due is-now">${esc(objective.nextCheck)}检查</span><button class="btn btn--primary btn--small" data-open-checkin="${objective.id}">写检查</button></div>
      </div>`;
    })
    .join("");

  const checkNotes = completedChecks
    .map(({ objective, check }) => {
      return `<div class="review-note">
        <div class="review-note__top">${statusPill(check.status)}<strong>${esc(objective.title)}</strong><span>· ${esc(check.date)} · ${esc(PEOPLE[check.author].name)}</span></div>
        <p>${esc(check.result)}</p>
        <div class="review-note__next">${icon("arrow-right")}<span>${esc(check.next)}</span></div>
      </div>`;
    })
    .join("");

  const followUps = objectiveFollowUps
    .map(
      (task) => `<div class="follow-item">
        <span class="task-check task-check--todo"></span>
        <div class="follow-item__main"><strong>${esc(task.title)}</strong><small>${avatar(task.owner)}<span>${esc(PEOPLE[task.owner].name)} · 截止 ${esc(task.due)}</span></small></div>
      </div>`,
    )
    .join("");

  return `<div class="page">
    <div class="page-heading">
      <div>
        <div class="eyebrow">周检查 · Weekly Check-in</div>
        <h1>看看哪里需要你决定下一步</h1>
        <p class="page-subtitle">12月22日 — 12月28日 · 不统计“做了多少”，先对照结果，然后决定继续、调整还是收口。</p>
      </div>
      <div class="heading-actions"><button class="btn" data-action="toast" data-message="原型：切换到上周">${icon("calendar")} 上一周</button><button class="btn btn--primary" data-action="toast" data-message="原型：新建检查">${icon("plus")} 新建检查</button></div>
    </div>
    <div class="stat-row">${statCards}</div>
    <div class="review-layout">
      <div class="main-column">
        <section class="card review-card">
          <div class="card-heading"><div><h2>等你检查</h2><p>到期或有风险的目标，优先处理。</p></div><span class="status-pill tone-amber">${waiting.length} 个待处理</span></div>
          <div class="review-list">${waitingRows}</div>
        </section>
        <section class="card review-card">
          <div class="card-heading"><div><h2>本周检查记录</h2><p>实际结果和下一步，都会留在目标里。</p></div><button class="side-link" style="margin-top:4px" data-action="toast" data-message="原型：查看全部检查">查看全部 ${icon("arrow-right")}</button></div>
          <div class="review-note-card" style="padding-top:0">${checkNotes}</div>
        </section>
      </div>
      <aside class="side-stack">
        <section class="card follow-card">
          <div class="side-card__head"><h3>检查之后</h3><span class="faint" style="font-size:10px">后续任务</span></div>
          <p class="side-card__line">下一步不用再维护一份“改进项”列表，它已经是一项可以推进的任务。</p>
          <div style="margin-top:9px">${followUps}</div>
          <button class="side-link" data-action="toast" data-message="原型：打开全部后续任务">查看全部 ${objectiveFollowUps.length} 项后续任务 ${icon("arrow-right")}</button>
        </section>
        <section class="card tip-card">
          <h3>检查不是汇报</h3>
          <p>写下实际结果，对照成功标准。然后做一个明确的决定——继续、调整、完成，或者终止。没有决定，检查就只是一段文字。</p>
        </section>
      </aside>
    </div>
  </div>`;
}

/* ------------------------------ today & tasks ------------------------------ */

const todayTasks = [
  { objectiveId: "o1", id: "b4", due: "今天", hint: "合同系统联调" },
  { objectiveId: "o2", id: "r2b", due: "明天", hint: "回滚脚本" },
  { objectiveId: "o1", id: "c4", due: "12-31", hint: "试点反馈" },
];

function renderToday() {
  const todayRows = todayTasks
    .map(({ objectiveId, id }) => {
      const objective = getObjective(objectiveId);
      const task = findTask(objectiveId, id);
      return `<div class="today-row" data-open-objective="${objectiveId}">
        <span class="task-check task-check--${task.status}">${task.status === "doing" ? `<span style="width:5px;height:5px;border-radius:50%;background:currentColor"></span>` : icon("check")}</span>
        <div class="today-row__main"><strong>${esc(task.title)}</strong><small>${icon("target")} ${esc(objective.title)}</small></div>
        <span class="today-tag">${esc(task.due)}</span>
        ${avatar(task.owner)}
      </div>`;
    })
    .join("");

  const waiting = objectives.filter((objective) => ["今天", "明天"].includes(objective.nextCheck));
  const waitingRows = waiting
    .map(
      (objective) => `<div class="review-row" style="padding-left:0;padding-right:0">
        <div class="review-row__main"><div class="review-row__title">${statusPill(objective.status)}<h3>${esc(objective.title)}</h3></div><p class="review-row__desc">${esc(latestCheck(objective).result)}</p></div>
        <div class="review-row__action"><span class="review-due is-now">${esc(objective.nextCheck)}检查</span><button class="btn btn--small" data-open-checkin="${objective.id}">写检查</button></div>
      </div>`,
    )
    .join("");

  return `<div class="page">
    <div class="page-heading">
      <div>
        <div class="eyebrow today-date">今日 · 12月26日 周五</div>
        <h1>今天，把重要的事往前推一步</h1>
        <p class="page-subtitle">3 项任务正在进行，2 个目标等你检查。先从最需要判断的那一个开始。</p>
      </div>
      <div class="heading-actions"><button class="btn btn--primary" data-action="toast" data-message="原型：快速添加任务">${icon("plus")} 快速添加</button></div>
    </div>
    <div class="stat-row">
      <div class="card stat-card"><span class="stat-card__icon tone-indigo">${icon("activity")}</span><div class="stat-card__copy"><span>正在进行</span><strong>3<small>项任务</small></strong></div></div>
      <div class="card stat-card"><span class="stat-card__icon tone-green">${icon("check-circle")}</span><div class="stat-card__copy"><span>今天完成</span><strong>2<small>项任务</small></strong></div></div>
      <div class="card stat-card"><span class="stat-card__icon tone-amber">${icon("clock")}</span><div class="stat-card__copy"><span>等你检查</span><strong>2<small>个目标</small></strong></div></div>
    </div>
    <div class="today-grid">
      <div class="main-column">
        <section class="card review-card">
          <div class="card-heading"><div><h2>今天要推进</h2><p>来自正在执行的目标。</p></div><button class="side-link" style="margin-top:4px" data-route="tasks">查看全部任务 ${icon("arrow-right")}</button></div>
          <div class="today-list">${todayRows}</div>
        </section>
        <section class="card review-card">
          <div class="card-heading"><div><h2>等你检查</h2><p>检查到期时，在这里提醒你。</p></div><button class="side-link" style="margin-top:4px" data-route="weekly">查看周检查 ${icon("arrow-right")}</button></div>
          <div class="review-list">${waitingRows}</div>
        </section>
      </div>
      <aside class="side-stack">
        ${recentActivityCard(getObjective("o1"))}
        <section class="card tip-card"><h3>把今天过成一个小闭环</h3><p>推进一项任务，写一条进展，到了检查日就对照成功标准。不需要每天都写很多，只要每一步都有依据。</p></section>
      </aside>
    </div>
  </div>`;
}

function renderTasksPage() {
  const rows = objectives.flatMap((objective) =>
    allTasksOf(objective.id).map((task) => ({ ...task, objective })),
  );
  const statusOrder = { doing: 0, todo: 1, done: 2 };
  rows.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);

  const body = rows
    .map(
      (task) => `<tr data-open-objective="${task.objective.id}" style="cursor:pointer">
        <td><span class="cell-main">${task.isRoot ? "" : `<span class="faint">└ </span>`}${esc(task.title)}</span><span class="cell-sub">${task.objective.title}</span></td>
        <td><span class="status-pill tone-${STATUS[task.objective.status].tone}">${STATUS[task.objective.status].label}</span></td>
        <td><span class="cell-owner">${avatar(task.owner)}${esc(PEOPLE[task.owner].name)}</span></td>
        <td>${esc(task.due)}</td>
        <td><span class="status-pill tone-${WORK_STATUS[task.status].tone}">${WORK_STATUS[task.status].label}</span></td>
      </tr>`,
    )
    .join("");

  return `<div class="page">
    <div class="page-heading">
      <div><div class="eyebrow">任务 · Work items</div><h1>所有行动项</h1><p class="page-subtitle">任务可以在目标下拆成子任务，也可以独立存在。状态、负责人和截止日期都在这里。</p></div>
      <div class="heading-actions"><button class="btn btn--primary" data-action="toast" data-message="原型：新建任务">${icon("plus")} 新建任务</button></div>
    </div>
    <div class="filter-bar">
      <button class="filter-chip is-active">全部 <b>${rows.length}</b></button>
      <button class="filter-chip">进行中 <b>${rows.filter((task) => task.status === "doing").length}</b></button>
      <button class="filter-chip">待开始 <b>${rows.filter((task) => task.status === "todo").length}</b></button>
      <button class="filter-chip">已完成 <b>${rows.filter((task) => task.status === "done").length}</b></button>
      <span class="filter-note">${icon("send")} 来自检查的后续任务 3</span>
    </div>
    <section class="card table-card">
      <table class="data-table">
        <thead><tr><th>任务</th><th>所属目标</th><th>负责人</th><th>截止</th><th>状态</th></tr></thead>
        <tbody>${body}</tbody>
      </table>
    </section>
  </div>`;
}

/* ------------------------------ check-in drawer ------------------------------ */

const DEFAULT_DRAWER = {
  status: "on_track",
  decision: "继续推进",
};

function renderDrawer(objective) {
  const check = latestCheck(objective);
  const stats = taskStats(objective.id);
  const currentCheck = check ?? { status: "on_track", result: "", blockers: "", next: "", decision: "继续推进" };
  const statusOptions = [
    { value: "on_track", label: "正常推进", desc: "按计划接近成功标准", tone: "green" },
    { value: "caution", label: "需要关注", desc: "有风险，但还有调整空间", tone: "amber" },
    { value: "off_track", label: "已偏离", desc: "需要改变计划或寻求支持", tone: "red" },
  ];

  const statusHTML = statusOptions
    .map(
      (option) => `<button type="button" class="status-option ${option.value === currentCheck.status ? "is-selected" : ""}" data-tone="${option.tone}" data-checkin-status="${option.value}"><strong>${option.label}</strong><small>${option.desc}</small></button>`,
    )
    .join("");

  const decisionOptions = ["继续推进", "调整计划", "完成并复盘", "终止"];
  const decisionHTML = decisionOptions
    .map(
      (value) => `<button type="button" class="decision-option ${value === (currentCheck.decision ?? DEFAULT_DRAWER.decision) ? "is-selected" : ""}" data-checkin-decision="${value}">${value}</button>`,
    )
    .join("");

  return `<div class="drawer-overlay" data-drawer-overlay>
    <section class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
      <header class="drawer__header">
        <div class="drawer__header-main">
          <div class="drawer__eyebrow">检查 · CHECK</div>
          <h2 id="drawer-title">写检查</h2>
          <p>${esc(objective.title)}</p>
        </div>
        <button class="drawer__close" type="button" data-action="close-drawer" aria-label="关闭">${icon("x")}</button>
      </header>
      <div class="drawer__body">
        <div class="drawer-context">
          <div class="eyebrow">本轮对照</div>
          <p>${esc(objective.successCriteria)}</p>
          <div class="drawer-context__stats">
            <span>${icon("tasks")} 任务 ${stats.done}/${stats.total}</span>
            <span>${icon("trend")} ${esc(objective.metric.name)} ${esc(objective.metric.current)} → ${esc(objective.metric.target)}</span>
          </div>
        </div>

        <div class="field-label">当前状态</div>
        <div class="status-options" id="status-options">${statusHTML}</div>

        <label class="field-label" for="checkin-result">本次实际结果 <span class="required">*</span></label>
        <textarea class="textarea" id="checkin-result" rows="4" placeholder="写下实际发生了什么，以及你用来判断的依据。">${esc(currentCheck.result ?? "")}</textarea>

        <label class="field-label" for="checkin-blockers">障碍 / 需要支持 <span class="optional">可选</span></label>
        <textarea class="textarea textarea--short" id="checkin-blockers" rows="2" placeholder="有什么卡住了，或者需要谁帮忙？">${esc(currentCheck.blockers ?? "")}</textarea>

        <label class="field-label" for="checkin-next">下一步 <span class="optional">可选</span></label>
        <textarea class="textarea textarea--short" id="checkin-next" rows="2" placeholder="接下来准备做什么？">${esc(currentCheck.next ?? "")}</textarea>
        <label class="follow-task-row"><input type="checkbox" checked /><span>把“下一步”直接创建为任务</span><span>归入本目标</span></label>

        <div class="field-label">本次检查后</div>
        <div class="decision-options" id="decision-options">${decisionHTML}</div>
      </div>
      <footer class="drawer__footer">
        <span class="drawer__footer-note">提交后更新目标状态，并自动写入动态。</span>
        <div class="drawer__footer-actions">
          <button class="btn btn--ghost" type="button" data-action="close-drawer">取消</button>
          <button class="btn btn--primary" type="button" data-action="submit-checkin">${icon("send")} 提交检查</button>
        </div>
      </footer>
    </section>
  </div>`;
}

/* ------------------------------ app shell ------------------------------ */

const state = {
  expanded: new Set(["o1:b"]),
  activityFilter: "all",
  drawerId: null,
};

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, "") || "objectives";
  const parts = raw.split("/").filter(Boolean);
  if (parts[0] === "objective" && parts[1]) {
    return { name: "objective", objectiveId: parts[1], tab: parts[2] ?? "tasks" };
  }
  return { name: parts[0] || "objectives" };
}

function activeNav(route) {
  if (route.name === "objective") return "objectives";
  if (route.name === "objectives") return "objectives";
  return route.name;
}

function setBreadcrumbs(route) {
  const root = $("#breadcrumbs");
  if (route.name === "objective") {
    const objective = getObjective(route.objectiveId);
    root.innerHTML = `<button data-route="objectives">工作台</button><span class="sep">/</span><button data-route="objectives">目标</button><span class="sep">/</span><span class="current">${esc(objective.title)}</span>`;
    return;
  }
  const titles = { objectives: "目标", tasks: "任务", weekly: "周检查", today: "今日" };
  root.innerHTML = `<span>工作台</span><span class="sep">/</span><span class="current">${titles[route.name] ?? "目标"}</span>`;
}

function renderMain() {
  const route = parseRoute();
  const main = $("#main");
  let content = "";

  if (route.name === "objective") {
    const objective = getObjective(route.objectiveId);
    content = renderObjectiveDetail(objective, route.tab);
  } else if (route.name === "tasks") {
    content = renderTasksPage();
  } else if (route.name === "weekly") {
    content = renderWeekly();
  } else if (route.name === "today") {
    content = renderToday();
  } else {
    content = renderObjectives();
  }

  main.innerHTML = content;
  const navKey = activeNav(route);
  $$(".nav-item[data-route]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.route === navKey);
  });
  setBreadcrumbs(route);
}

function showToast(message) {
  const root = $("#toast-root");
  const node = document.createElement("div");
  node.className = "toast";
  node.textContent = message;
  root.append(node);
  window.setTimeout(() => node.remove(), 2400);
}

function openCheckin(objectiveId) {
  const objective = getObjective(objectiveId);
  state.drawerId = objectiveId;
  const root = $("#drawer-root");
  root.innerHTML = renderDrawer(objective);
  document.documentElement.style.overflow = "hidden";
  const close = $("[data-action='close-drawer']", root);
  close?.focus();
}

function closeDrawer() {
  state.drawerId = null;
  $("#drawer-root").innerHTML = "";
  document.documentElement.style.overflow = "";
}

function go(route) {
  if (location.hash === `#${route}`) {
    renderMain();
  } else {
    location.hash = route;
  }
}

document.addEventListener("click", (event) => {
  const target = event.target.closest(
    "[data-route], [data-open-objective], [data-tab], [data-action], [data-toggle-task], [data-open-checkin], [data-activity-filter], [data-checkin-status], [data-checkin-decision]",
  );
  if (!target) return;

  if (target.dataset.checkinStatus !== undefined) {
    $$("[data-checkin-status]").forEach((button) => button.classList.toggle("is-selected", button === target));
    return;
  }
  if (target.dataset.checkinDecision !== undefined) {
    $$("[data-checkin-decision]").forEach((button) => button.classList.toggle("is-selected", button === target));
    return;
  }
  if (target.dataset.toggleTask) {
    const key = target.dataset.toggleTask;
    if (state.expanded.has(key)) state.expanded.delete(key);
    else state.expanded.add(key);
    renderMain();
    return;
  }
  if (target.dataset.activityFilter) {
    state.activityFilter = target.dataset.activityFilter;
    renderMain();
    return;
  }
  if (target.dataset.openCheckin) {
    openCheckin(target.dataset.openCheckin);
    return;
  }
  if (target.dataset.openObjective) {
    location.hash = `objective/${target.dataset.openObjective}/tasks`;
    return;
  }
  if (target.dataset.tab) {
    const objectiveId = target.dataset.objectiveId ?? state.drawerId ?? "o1";
    location.hash = `objective/${objectiveId}/${target.dataset.tab}`;
    return;
  }
  if (target.dataset.route) {
    location.hash = target.dataset.route;
    return;
  }
  if (target.dataset.action === "close-drawer") {
    closeDrawer();
    return;
  }
  if (target.dataset.action === "submit-checkin") {
    const objectiveId = state.drawerId;
    closeDrawer();
    showToast(`检查已提交：${getObjective(objectiveId).title}`);
    return;
  }
  if (target.dataset.action === "toast") {
    showToast(target.dataset.message ?? "原型操作");
  }
});

document.addEventListener("click", (event) => {
  if (event.target.matches?.("[data-drawer-overlay]")) closeDrawer();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.drawerId) closeDrawer();
  if ((event.key === "Enter" || event.key === " ") && event.target.matches?.("[data-open-objective]")) {
    event.preventDefault();
    event.target.click();
  }
});

window.addEventListener("hashchange", () => {
  if (state.drawerId) closeDrawer();
  renderMain();
});

if (!location.hash) location.hash = "objectives";
renderMain();
