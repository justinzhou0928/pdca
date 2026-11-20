create schema if not exists app;--> statement-breakpoint
create schema if not exists tenancy;--> statement-breakpoint
alter table public."items" set schema app;--> statement-breakpoint
alter table public."logs" set schema app;--> statement-breakpoint
alter table public."reviews" set schema app;--> statement-breakpoint
alter table public."actions" set schema app;--> statement-breakpoint
alter table auth."organization" set schema tenancy;--> statement-breakpoint
alter table auth."member" set schema tenancy;--> statement-breakpoint
alter table auth."invitation" set schema tenancy;--> statement-breakpoint
alter sequence if exists public."items_id_seq" set schema app;--> statement-breakpoint
alter sequence if exists public."logs_id_seq" set schema app;--> statement-breakpoint
alter sequence if exists public."reviews_id_seq" set schema app;--> statement-breakpoint
alter sequence if exists public."actions_id_seq" set schema app;--> statement-breakpoint
alter table app."items" drop constraint if exists "items_tenant_id_organization_id_fk";--> statement-breakpoint
alter table app."items" add constraint "items_tenant_id_organization_id_fk" foreign key ("tenant_id") references tenancy."organization"("id") on delete restrict;--> statement-breakpoint
alter table app."logs" drop constraint if exists "logs_tenant_id_organization_id_fk";--> statement-breakpoint
alter table app."logs" add constraint "logs_tenant_id_organization_id_fk" foreign key ("tenant_id") references tenancy."organization"("id") on delete restrict;--> statement-breakpoint
alter table app."reviews" drop constraint if exists "reviews_tenant_id_organization_id_fk";--> statement-breakpoint
alter table app."reviews" add constraint "reviews_tenant_id_organization_id_fk" foreign key ("tenant_id") references tenancy."organization"("id") on delete restrict;--> statement-breakpoint
alter table app."actions" drop constraint if exists "actions_tenant_id_organization_id_fk";--> statement-breakpoint
alter table app."actions" add constraint "actions_tenant_id_organization_id_fk" foreign key ("tenant_id") references tenancy."organization"("id") on delete restrict;--> statement-breakpoint
comment on schema auth is 'Better Auth core: identity and sessions. No business columns or app migrations here.';--> statement-breakpoint
comment on schema tenancy is 'Tenant boundary: organization, member, invitation. Domain-owned, managed through Better Auth organization plugin.';--> statement-breakpoint
comment on schema app is 'PDCA business data. Owned by app migrations; RLS enforced.';--> statement-breakpoint
comment on schema public is 'Reserved default schema. PDCA tables live in app, tenancy, and auth.';--> statement-breakpoint
comment on table app.items is 'Business item. tenant_id -> tenancy.organization with ON DELETE RESTRICT.';--> statement-breakpoint
comment on table app.logs is 'Business execution log. tenant_id -> tenancy.organization with ON DELETE RESTRICT.';--> statement-breakpoint
comment on table app.reviews is 'Business review. tenant_id -> tenancy.organization with ON DELETE RESTRICT.';--> statement-breakpoint
comment on table app.actions is 'Business improvement action. tenant_id -> tenancy.organization with ON DELETE RESTRICT.';--> statement-breakpoint
comment on table tenancy.organization is 'Tenant organization. Deleting it is restricted while business data exists.';--> statement-breakpoint
comment on table tenancy.member is 'Organization membership.';--> statement-breakpoint
comment on table tenancy.invitation is 'Organization invitation.';
