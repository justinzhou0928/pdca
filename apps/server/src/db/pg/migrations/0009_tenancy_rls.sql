-- 租户边界表补 RLS：应用角色（pdca_app）读写必须带租户上下文，
-- Better Auth 走独立的 pdca_auth（BYPASSRLS），不依赖这里的策略。
-- 不用 FORCE：owner 仍需执行运维与迁移脚本，隔离靠"非属主角色 + 策略"实现。

alter table tenancy."organization" enable row level security;--> statement-breakpoint
create policy "organization_tenant_read" on tenancy."organization" for select
  using (
    current_setting('app.is_platform_admin', true) = 'on'
    or "id" = current_setting('app.tenant_id', true)
    or exists (
      select 1 from tenancy."member" m
      where m."organization_id" = tenancy."organization"."id"
        and m."user_id" = current_setting('app.user_id', true)
    )
  );--> statement-breakpoint
create policy "organization_tenant_write" on tenancy."organization" for all
  using (current_setting('app.is_platform_admin', true) = 'on')
  with check (current_setting('app.is_platform_admin', true) = 'on');--> statement-breakpoint

alter table tenancy."member" enable row level security;--> statement-breakpoint
create policy "member_tenant_read" on tenancy."member" for select
  using (
    current_setting('app.is_platform_admin', true) = 'on'
    or "organization_id" = current_setting('app.tenant_id', true)
    or "user_id" = current_setting('app.user_id', true)
  );--> statement-breakpoint
create policy "member_tenant_write" on tenancy."member" for all
  using (current_setting('app.is_platform_admin', true) = 'on')
  with check (current_setting('app.is_platform_admin', true) = 'on');--> statement-breakpoint

alter table tenancy."invitation" enable row level security;--> statement-breakpoint
create policy "invitation_tenant_read" on tenancy."invitation" for select
  using (
    current_setting('app.is_platform_admin', true) = 'on'
    or "organization_id" = current_setting('app.tenant_id', true)
  );--> statement-breakpoint
create policy "invitation_tenant_write" on tenancy."invitation" for all
  using (current_setting('app.is_platform_admin', true) = 'on')
  with check (current_setting('app.is_platform_admin', true) = 'on');