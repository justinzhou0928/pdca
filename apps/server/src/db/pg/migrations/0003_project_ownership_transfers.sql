-- Ownership changes require an explicit, short-lived acceptance by the target user.

create table app.project_ownership_transfers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references app.projects(id) on delete cascade,
  from_owner_id text not null references auth."user"(id) on delete cascade,
  to_user_id text not null references auth."user"(id) on delete cascade,
  requested_by text not null references auth."user"(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null
);
--> statement-breakpoint
create index project_ownership_transfers_project_idx
  on app.project_ownership_transfers (project_id, accepted_at, expires_at);
--> statement-breakpoint
create index project_ownership_transfers_target_idx
  on app.project_ownership_transfers (to_user_id, accepted_at);
