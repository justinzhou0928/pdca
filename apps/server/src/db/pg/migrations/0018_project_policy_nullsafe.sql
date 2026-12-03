-- current_setting 未设置时可能返回空字符串，直接转 uuid 会报错；统一用 nullif 处理。
drop policy if exists items_project_isolation on app.items;--> statement-breakpoint
drop policy if exists logs_project_isolation on app.logs;--> statement-breakpoint
drop policy if exists reviews_project_isolation on app.reviews;--> statement-breakpoint
drop policy if exists actions_project_isolation on app.actions;--> statement-breakpoint

create policy items_project_isolation on app.items for all
  using (project_id = nullif(current_setting('app.project_id', true), '')::uuid)
  with check (project_id = nullif(current_setting('app.project_id', true), '')::uuid);--> statement-breakpoint
create policy logs_project_isolation on app.logs for all
  using (project_id = nullif(current_setting('app.project_id', true), '')::uuid)
  with check (project_id = nullif(current_setting('app.project_id', true), '')::uuid);--> statement-breakpoint
create policy reviews_project_isolation on app.reviews for all
  using (project_id = nullif(current_setting('app.project_id', true), '')::uuid)
  with check (project_id = nullif(current_setting('app.project_id', true), '')::uuid);--> statement-breakpoint
create policy actions_project_isolation on app.actions for all
  using (project_id = nullif(current_setting('app.project_id', true), '')::uuid)
  with check (project_id = nullif(current_setting('app.project_id', true), '')::uuid);--> statement-breakpoint