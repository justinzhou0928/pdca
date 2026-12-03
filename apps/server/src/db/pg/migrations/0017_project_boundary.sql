-- 业务边界从个人租户迁移到项目：一个组织映射一个私有项目，业务行改挂 project_id。
create table app.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id text not null references auth."user"(id) on delete restrict,
  visibility text not null default 'private' check (visibility in ('private', 'shared')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  archived_at timestamptz
);--> statement-breakpoint

create table app.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references app.projects(id) on delete cascade,
  user_id text references auth."user"(id) on delete cascade,
  email text not null,
  role text not null default 'viewer' check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null
);--> statement-breakpoint

create unique index project_members_project_email_uidx on app.project_members (project_id, email);--> statement-breakpoint
create index project_members_project_idx on app.project_members (project_id);--> statement-breakpoint
create index project_members_user_idx on app.project_members (user_id);--> statement-breakpoint
create index projects_owner_idx on app.projects (owner_id);--> statement-breakpoint

insert into app.projects (id, name, owner_id, visibility, created_at, updated_at)
select
  o.id::uuid,
  o.name,
  m.user_id,
  'private',
  o.created_at,
  o.created_at
from tenancy.organization o
join lateral (
  select user_id
  from tenancy.member
  where organization_id = o.id
  order by (role = 'owner') desc, created_at
  limit 1
) m on true;--> statement-breakpoint

insert into app.project_members (project_id, user_id, email, role, created_at)
select
  m.organization_id::uuid,
  m.user_id,
  u.email,
  case when m.role = 'owner' then 'owner' else 'editor' end,
  m.created_at
from tenancy.member m
join auth."user" u on u.id = m.user_id
join app.projects p on p.id = m.organization_id::uuid
on conflict (project_id, email) do nothing;--> statement-breakpoint

alter table app.items add column project_id uuid;--> statement-breakpoint
update app.items set project_id = tenant_id::uuid;--> statement-breakpoint
alter table app.logs add column project_id uuid;--> statement-breakpoint
update app.logs set project_id = tenant_id::uuid;--> statement-breakpoint
alter table app.reviews add column project_id uuid;--> statement-breakpoint
update app.reviews set project_id = tenant_id::uuid;--> statement-breakpoint
alter table app.actions add column project_id uuid;--> statement-breakpoint
update app.actions set project_id = tenant_id::uuid;--> statement-breakpoint

drop policy if exists items_tenant_isolation on app.items;--> statement-breakpoint
drop policy if exists logs_tenant_isolation on app.logs;--> statement-breakpoint
drop policy if exists reviews_tenant_isolation on app.reviews;--> statement-breakpoint
drop policy if exists actions_tenant_isolation on app.actions;--> statement-breakpoint

alter table app.items drop column tenant_id cascade;--> statement-breakpoint
alter table app.logs drop column tenant_id cascade;--> statement-breakpoint
alter table app.reviews drop column tenant_id cascade;--> statement-breakpoint
alter table app.actions drop column tenant_id cascade;--> statement-breakpoint

alter table app.items alter column project_id set not null;--> statement-breakpoint
alter table app.logs alter column project_id set not null;--> statement-breakpoint
alter table app.reviews alter column project_id set not null;--> statement-breakpoint
alter table app.actions alter column project_id set not null;--> statement-breakpoint

alter table app.items add constraint items_project_id_fk foreign key (project_id) references app.projects(id) on delete restrict;--> statement-breakpoint
alter table app.logs add constraint logs_project_id_fk foreign key (project_id) references app.projects(id) on delete restrict;--> statement-breakpoint
alter table app.reviews add constraint reviews_project_id_fk foreign key (project_id) references app.projects(id) on delete restrict;--> statement-breakpoint
alter table app.actions add constraint actions_project_id_fk foreign key (project_id) references app.projects(id) on delete restrict;--> statement-breakpoint

create index items_project_idx on app.items (project_id);--> statement-breakpoint
create index items_project_updated_idx on app.items (project_id, updated_at);--> statement-breakpoint
create index logs_project_item_idx on app.logs (project_id, item_id);--> statement-breakpoint
create index reviews_project_idx on app.reviews (project_id);--> statement-breakpoint
create index actions_project_idx on app.actions (project_id);--> statement-breakpoint

alter table app.projects enable row level security;--> statement-breakpoint
alter table app.project_members enable row level security;--> statement-breakpoint
alter table app.items enable row level security;--> statement-breakpoint
alter table app.logs enable row level security;--> statement-breakpoint
alter table app.reviews enable row level security;--> statement-breakpoint
alter table app.actions enable row level security;--> statement-breakpoint

create policy items_project_isolation on app.items for all
  using (project_id = current_setting('app.project_id', true)::uuid)
  with check (project_id = current_setting('app.project_id', true)::uuid);--> statement-breakpoint
create policy logs_project_isolation on app.logs for all
  using (project_id = current_setting('app.project_id', true)::uuid)
  with check (project_id = current_setting('app.project_id', true)::uuid);--> statement-breakpoint
create policy reviews_project_isolation on app.reviews for all
  using (project_id = current_setting('app.project_id', true)::uuid)
  with check (project_id = current_setting('app.project_id', true)::uuid);--> statement-breakpoint
create policy actions_project_isolation on app.actions for all
  using (project_id = current_setting('app.project_id', true)::uuid)
  with check (project_id = current_setting('app.project_id', true)::uuid);--> statement-breakpoint

alter table app.items force row level security;--> statement-breakpoint
alter table app.logs force row level security;--> statement-breakpoint
alter table app.reviews force row level security;--> statement-breakpoint
alter table app.actions force row level security;--> statement-breakpoint

drop table if exists tenancy.invitation cascade;--> statement-breakpoint
drop table if exists tenancy.member cascade;--> statement-breakpoint
drop table if exists tenancy.organization cascade;--> statement-breakpoint
drop schema if exists tenancy cascade;--> statement-breakpoint