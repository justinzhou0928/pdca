create schema if not exists auth;--> statement-breakpoint
alter table public."user" set schema auth;--> statement-breakpoint
alter table public."session" set schema auth;--> statement-breakpoint
alter table public."account" set schema auth;--> statement-breakpoint
alter table public."verification" set schema auth;--> statement-breakpoint
alter table public."organization" set schema auth;--> statement-breakpoint
alter table public."member" set schema auth;--> statement-breakpoint
alter table public."invitation" set schema auth;--> statement-breakpoint
comment on schema auth is 'Better Auth managed schema. No business columns, RLS policies, or app migrations here.';--> statement-breakpoint
comment on schema public is 'PDCA business schema. Owned by apps/server migrations; RLS enforced.';--> statement-breakpoint
comment on table auth."user" is 'Better Auth core: identity. Do not add business columns or RLS here.';--> statement-breakpoint
comment on table auth.session is 'Better Auth core: login sessions. Cross-tenant lookup by design.';--> statement-breakpoint
comment on table auth.account is 'Better Auth core: credentials and OAuth accounts.';--> statement-breakpoint
comment on table auth.verification is 'Better Auth core: verification tokens.';--> statement-breakpoint
comment on table auth.organization is 'Better Auth organization plugin. Also the tenant boundary referenced by business.tenant_id.';--> statement-breakpoint
comment on table auth.member is 'Better Auth organization plugin: organization membership.';--> statement-breakpoint
comment on table auth.invitation is 'Better Auth organization plugin: invitations.';
