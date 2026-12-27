-- PDCA v2 initial baseline. Fresh database only: the old items/plan_nodes/logs/reviews/actions
-- model is intentionally not migrated. There is no compatibility layer.

create schema if not exists auth;
create schema if not exists app;

-- ---------------------------------------------------------------------------
-- Identity (Better Auth)
-- ---------------------------------------------------------------------------
create table auth."user" (
  id text primary key,
  name text not null,
  email text not null unique,
  email_verified boolean not null default false,
  image text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  role text
);
--> statement-breakpoint

create table auth.session (
  id text primary key,
  expires_at timestamptz not null,
  token text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ip_address text,
  user_agent text,
  user_id text not null references auth."user"(id) on delete cascade
);
--> statement-breakpoint
create index session_user_id_idx on auth.session (user_id);
--> statement-breakpoint

create table auth.account (
  id text primary key,
  account_id text not null,
  provider_id text not null,
  user_id text not null references auth."user"(id) on delete cascade,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
--> statement-breakpoint
create index account_user_id_idx on auth.account (user_id);
--> statement-breakpoint

create table auth.verification (
  id text primary key,
  identifier text not null,
  value text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
--> statement-breakpoint
create index verification_identifier_idx on auth.verification (identifier);
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Access boundary: a project is the collaboration and RLS boundary.
-- ---------------------------------------------------------------------------
create table app.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null constraint projects_name_check check (length(btrim(name)) > 0),
  owner_id text not null references auth."user"(id) on delete restrict,
  visibility text not null default 'private' constraint projects_visibility_check check (visibility in ('private', 'shared')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  archived_at timestamptz
);
--> statement-breakpoint
create index projects_owner_idx on app.projects (owner_id);
--> statement-breakpoint

create table app.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references app.projects(id) on delete cascade,
  user_id text references auth."user"(id) on delete cascade,
  email text not null constraint project_members_email_check check (length(btrim(email)) > 0),
  role text not null default 'viewer' constraint project_members_role_check check (role in ('owner', 'editor', 'viewer')),
  invite_token_hash text,
  invite_expires_at timestamptz,
  created_at timestamptz not null,
  constraint project_members_project_email_key unique (project_id, email)
);
--> statement-breakpoint
create index project_members_project_idx on app.project_members (project_id);
--> statement-breakpoint
create index project_members_user_idx on app.project_members (user_id);
--> statement-breakpoint
create unique index project_members_invite_token_uidx on app.project_members (invite_token_hash);
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Objective: one complete PDCA cycle. Status is health for active items and a
-- lifecycle terminal value for closed items.
-- ---------------------------------------------------------------------------
create table app.objectives (
  id serial primary key,
  project_id uuid not null references app.projects(id) on delete restrict,
  title text not null constraint objectives_title_check check (length(btrim(title)) > 0),
  description text,
  success_criteria text not null constraint objectives_success_criteria_check check (length(btrim(success_criteria)) > 0),
  owner_id text not null references auth."user"(id) on delete restrict,
  reviewer_id text references auth."user"(id) on delete set null,
  due_at timestamptz,
  next_check_at timestamptz,
  checkin_cadence_days integer not null default 7 constraint objectives_cadence_check check (checkin_cadence_days between 1 and 365),
  status text not null default 'on_track' constraint objectives_status_check
    check (status in ('on_track', 'caution', 'off_track', 'achieved', 'cancelled')),
  closed_at timestamptz,
  closed_by text references auth."user"(id) on delete set null,
  retrospective text,
  metric_name text,
  metric_unit text,
  metric_direction text,
  metric_baseline double precision,
  metric_target double precision,
  metric_current double precision,
  created_by text references auth."user"(id) on delete set null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint objectives_project_id_id_key unique (project_id, id),
  constraint objectives_closed_check check (
    (status in ('achieved', 'cancelled')) = (closed_at is not null)
  ),
  constraint objectives_metric_shape_check check (
    (metric_name is null and metric_unit is null and metric_direction is null
      and metric_baseline is null and metric_target is null and metric_current is null)
    or
    (metric_name is not null and length(btrim(metric_name)) > 0
      and metric_direction is not null and metric_baseline is not null
      and metric_target is not null and metric_current is not null)
  ),
  constraint objectives_metric_direction_check check (
    metric_direction is null
    or (metric_direction = 'lower_is_better' and metric_target < metric_baseline)
    or (metric_direction = 'higher_is_better' and metric_target > metric_baseline)
  ),
  constraint objectives_metric_direction_value_check check (
    metric_direction is null or metric_direction in ('lower_is_better', 'higher_is_better')
  )
);
--> statement-breakpoint
create index objectives_project_status_idx on app.objectives (project_id, status);
--> statement-breakpoint
create index objectives_project_next_check_idx on app.objectives (project_id, next_check_at);
--> statement-breakpoint
create index objectives_project_owner_idx on app.objectives (project_id, owner_id);
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- CheckIn: C-stage record + immutable snapshot of work/metric state at submit.
-- ---------------------------------------------------------------------------
create table app.check_ins (
  id serial primary key,
  project_id uuid not null references app.projects(id) on delete restrict,
  objective_id integer not null,
  status text not null constraint check_ins_status_check check (status in ('on_track', 'caution', 'off_track')),
  result text not null constraint check_ins_result_check check (length(btrim(result)) > 0),
  blockers text,
  next_step text,
  decision text not null constraint check_ins_decision_check check (decision in ('continue', 'adjust', 'complete', 'stop')),
  metric_value double precision,
  work_done integer not null default 0 constraint check_ins_work_done_check check (work_done >= 0),
  work_total integer not null default 0 constraint check_ins_work_total_check check (work_total >= 0 and work_done <= work_total),
  retrospective text,
  created_by text references auth."user"(id) on delete set null,
  created_at timestamptz not null,
  constraint check_ins_objective_fk foreign key (project_id, objective_id)
    references app.objectives (project_id, id) on delete cascade,
  constraint check_ins_complete_retrospective_check check (decision <> 'complete' or retrospective is not null)
);
--> statement-breakpoint
create index check_ins_objective_created_idx on app.check_ins (project_id, objective_id, created_at);
--> statement-breakpoint
create index check_ins_project_created_idx on app.check_ins (project_id, created_at);
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- WorkItem: generic, recursively hierarchical action item. There is no node/plan kind.
-- ---------------------------------------------------------------------------
create table app.work_items (
  id serial primary key,
  project_id uuid not null references app.projects(id) on delete restrict,
  objective_id integer,
  parent_id integer,
  title text not null constraint work_items_title_check check (length(btrim(title)) > 0 and length(title) <= 200),
  description text,
  status text not null default 'todo' constraint work_items_status_check check (status in ('todo', 'doing', 'done', 'cancelled')),
  owner_id text references auth."user"(id) on delete set null,
  due_at timestamptz,
  position integer not null default 0 constraint work_items_position_check check (position >= 0),
  origin_check_in_id integer,
  completed_at timestamptz,
  created_by text references auth."user"(id) on delete set null,
  updated_by text references auth."user"(id) on delete set null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint work_items_project_id_id_key unique (project_id, id),
  constraint work_items_project_objective_id_key unique (project_id, objective_id, id),
  constraint work_items_objective_fk foreign key (project_id, objective_id)
    references app.objectives (project_id, id) on delete cascade,
  constraint work_items_parent_fk foreign key (project_id, objective_id, parent_id)
    references app.work_items (project_id, objective_id, id) on delete cascade,
  constraint work_items_origin_check_in_fk foreign key (origin_check_in_id)
    references app.check_ins (id) on delete set null,
  constraint work_items_completed_check check (
    (status = 'done') = (completed_at is not null)
  ),
  constraint work_items_subtask_objective_check check (parent_id is null or objective_id is not null)
);
--> statement-breakpoint
create index work_items_objective_position_idx on app.work_items (project_id, objective_id, position);
--> statement-breakpoint
create index work_items_parent_position_idx on app.work_items (project_id, parent_id, position);
--> statement-breakpoint
create index work_items_owner_idx on app.work_items (project_id, owner_id);
--> statement-breakpoint
create index work_items_due_idx on app.work_items (project_id, due_at);
--> statement-breakpoint

-- Worklogs: real effort, not narrative logs or generated audit lines.
create table app.worklogs (
  id serial primary key,
  project_id uuid not null references app.projects(id) on delete restrict,
  work_item_id integer not null,
  minutes integer not null constraint worklogs_minutes_check check (minutes between 1 and 1440),
  note text,
  occurred_at timestamptz not null,
  created_by text references auth."user"(id) on delete set null,
  created_at timestamptz not null,
  constraint worklogs_work_item_fk foreign key (project_id, work_item_id)
    references app.work_items (project_id, id) on delete cascade
);
--> statement-breakpoint
create index worklogs_item_occurred_idx on app.worklogs (project_id, work_item_id, occurred_at);
--> statement-breakpoint

-- Comments: human-written progress notes and discussion. Activity is separate.
create table app.comments (
  id serial primary key,
  project_id uuid not null references app.projects(id) on delete restrict,
  objective_id integer not null,
  author_id text references auth."user"(id) on delete set null,
  body text not null constraint comments_body_check check (length(btrim(body)) > 0),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint comments_objective_fk foreign key (project_id, objective_id)
    references app.objectives (project_id, id) on delete cascade
);
--> statement-breakpoint
create index comments_objective_created_idx on app.comments (project_id, objective_id, created_at);
--> statement-breakpoint

-- Activity: system-authored, append-only by API, written in the same transaction as the mutation.
create table app.activities (
  id bigserial primary key,
  project_id uuid not null references app.projects(id) on delete restrict,
  objective_id integer,
  work_item_id integer references app.work_items(id) on delete set null,
  actor_id text references auth."user"(id) on delete set null,
  kind text not null constraint activities_kind_check check (kind in (
    'objective.created', 'objective.updated', 'objective.reopened', 'objective.closed',
    'check_in.created', 'work_item.created', 'work_item.updated',
    'work_item.status_changed', 'work_item.reordered',
    'comment.created', 'worklog.created'
  )),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null
);
--> statement-breakpoint
create index activities_objective_created_idx on app.activities (project_id, objective_id, created_at);
--> statement-breakpoint
create index activities_created_idx on app.activities (project_id, created_at);
--> statement-breakpoint

-- Platform admin audit: global append-only event log.
create table app.admin_audit (
  id bigserial primary key,
  actor_id text not null references auth."user"(id) on delete restrict,
  action text not null,
  target_type text not null,
  target_id text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);
--> statement-breakpoint
create index admin_audit_created_idx on app.admin_audit (created_at);
--> statement-breakpoint
