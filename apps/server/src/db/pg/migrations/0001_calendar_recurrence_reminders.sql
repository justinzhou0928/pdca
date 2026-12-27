-- Calendar, recurring tasks and in-app reminders (Phase 1).
-- Existing tasks stay all-day by default; reminders are opt-in per task/series.

alter table app.work_items
  add column all_day boolean not null default true,
  add column reminder_offsets_minutes jsonb not null default '[]'::jsonb,
  add column recurrence_series_id uuid,
  add column occurrence_at timestamptz;
--> statement-breakpoint
alter table app.work_items
  add constraint work_items_reminder_offsets_check check (jsonb_typeof(reminder_offsets_minutes) = 'array');
--> statement-breakpoint

create table app.recurring_task_series (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references app.projects(id) on delete cascade,
  objective_id integer,
  title text not null constraint recurring_task_series_title_check check (length(btrim(title)) > 0 and length(title) <= 200),
  description text,
  owner_id text references auth."user"(id) on delete set null,
  rrule text not null constraint recurring_task_series_rrule_check check (length(btrim(rrule)) > 0),
  timezone text not null default 'Asia/Shanghai',
  dtstart timestamptz not null,
  all_day boolean not null default true,
  reminder_offsets_minutes jsonb not null default '[]'::jsonb
    constraint recurring_task_series_reminder_offsets_check check (jsonb_typeof(reminder_offsets_minutes) = 'array'),
  active boolean not null default true,
  created_by text references auth."user"(id) on delete set null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint recurring_task_series_objective_fk foreign key (project_id, objective_id)
    references app.objectives (project_id, id)
);
--> statement-breakpoint
create index recurring_task_series_project_active_idx on app.recurring_task_series (project_id, active);
--> statement-breakpoint
alter table app.work_items
  add constraint work_items_recurrence_series_fk foreign key (recurrence_series_id)
    references app.recurring_task_series (id) on delete set null;
--> statement-breakpoint
create unique index work_items_series_occurrence_uidx on app.work_items (recurrence_series_id, occurrence_at);
--> statement-breakpoint
create index work_items_project_series_idx on app.work_items (project_id, recurrence_series_id);
--> statement-breakpoint

create table app.reminders (
  id bigserial primary key,
  project_id uuid not null references app.projects(id) on delete cascade,
  work_item_id integer not null,
  user_id text not null references auth."user"(id) on delete cascade,
  offset_minutes integer not null constraint reminders_offset_check check (offset_minutes >= 0 and offset_minutes <= 43200),
  remind_at timestamptz not null,
  status text not null default 'pending' constraint reminders_status_check check (status in ('pending', 'read')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint reminders_work_item_fk foreign key (project_id, work_item_id)
    references app.work_items (project_id, id) on delete cascade,
  constraint reminders_unique unique (work_item_id, user_id, offset_minutes, remind_at)
);
--> statement-breakpoint
create index reminders_project_user_remind_idx on app.reminders (project_id, user_id, remind_at);
--> statement-breakpoint
create index reminders_work_item_idx on app.reminders (work_item_id);
