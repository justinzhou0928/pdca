create table app.admin_audit (
  id bigserial primary key,
  actor_id text not null references auth."user"(id) on delete restrict,
  action text not null,
  target_type text not null,
  target_id text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);

create index admin_audit_created_idx on app.admin_audit (created_at desc);
alter table app.admin_audit enable row level security;