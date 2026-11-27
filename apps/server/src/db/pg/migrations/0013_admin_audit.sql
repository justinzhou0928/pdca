-- 管理员操作审计：跨租户但只允许平台管理员读写，普通业务 RLS 不可见。
create table app."admin_audit_events" (
  "id" bigserial primary key not null,
  "actor_id" text not null,
  "actor_email" text not null,
  "action" text not null,
  "target_user_id" text,
  "target_email" text,
  "detail" jsonb default '{}'::jsonb not null,
  "ip" text,
  "user_agent" text,
  "created_at" timestamp with time zone not null
);--> statement-breakpoint
create index "admin_audit_created_idx" on app."admin_audit_events" ("created_at");--> statement-breakpoint
alter table app."admin_audit_events" enable row level security;--> statement-breakpoint
alter table app."admin_audit_events" force row level security;--> statement-breakpoint
create policy "admin_audit_admin_only" on app."admin_audit_events" for all
  using (current_setting('app.is_platform_admin', true) = 'on')
  with check (current_setting('app.is_platform_admin', true) = 'on');--> statement-breakpoint
comment on table app."admin_audit_events" is 'Platform-admin audit trail. No tenant_id: only platform admins can read/write.';
