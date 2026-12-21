-- 方案与节点：P 阶段结构化为「节点 ▸ 方案」两级分支树（kind + parent_id 邻接表），
-- 节点完成态由子方案推导；执行记录加来源标记（kind / plan_node_id），树变化自动留痕。

create table app.plan_nodes (
  id serial primary key,
  project_id uuid not null references app.projects(id) on delete restrict,
  item_id integer not null references app.items(id) on delete cascade,
  parent_id integer references app.plan_nodes(id) on delete cascade,
  kind text not null check (kind in ('node', 'plan')),
  title text not null,
  position integer not null,
  done boolean not null default false,
  done_at timestamptz,
  created_by text default nullif(current_setting('app.user_id', true), '')
    references auth."user"(id) on delete set null,
  updated_by text default nullif(current_setting('app.user_id', true), '')
    references auth."user"(id) on delete set null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint plan_nodes_shape_check check (
    (kind = 'node' and parent_id is null) or (kind = 'plan' and parent_id is not null)
  )
);--> statement-breakpoint

create index plan_nodes_project_item_idx on app.plan_nodes (project_id, item_id, position);--> statement-breakpoint
create index plan_nodes_parent_idx on app.plan_nodes (parent_id);--> statement-breakpoint

alter table app.plan_nodes enable row level security;--> statement-breakpoint
alter table app.plan_nodes force row level security;--> statement-breakpoint
create policy plan_nodes_project_isolation on app.plan_nodes for all
  using (project_id = current_setting('app.project_id', true)::uuid)
  with check (project_id = current_setting('app.project_id', true)::uuid);--> statement-breakpoint

alter table app.logs
  add column plan_node_id integer references app.plan_nodes(id) on delete set null;--> statement-breakpoint
alter table app.logs
  add column kind text not null default 'manual' check (kind in ('manual', 'node'));
