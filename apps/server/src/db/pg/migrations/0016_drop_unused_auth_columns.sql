-- 移除已停用的 Better Auth admin / organization 插件字段：
-- 站内不再提供封禁、冒充或组织切换，角色只保留 role。
alter table auth."user" drop column if exists banned;--> statement-breakpoint
alter table auth."user" drop column if exists ban_reason;--> statement-breakpoint
alter table auth."user" drop column if exists ban_expires;--> statement-breakpoint
alter table auth."session" drop column if exists impersonated_by;--> statement-breakpoint
alter table auth."session" drop column if exists active_organization_id;--> statement-breakpoint