alter table app.logs
  add column created_by text default nullif(current_setting('app.user_id', true), '')
    references auth."user"(id) on delete set null,
  add column updated_by text default nullif(current_setting('app.user_id', true), '')
    references auth."user"(id) on delete set null;

alter table app.reviews
  add column created_by text default nullif(current_setting('app.user_id', true), '')
    references auth."user"(id) on delete set null;

alter table app.actions
  add column created_by text default nullif(current_setting('app.user_id', true), '')
    references auth."user"(id) on delete set null,
  add column updated_by text default nullif(current_setting('app.user_id', true), '')
    references auth."user"(id) on delete set null;

update app.logs l
   set created_by = p.owner_id, updated_by = p.owner_id
  from app.projects p
 where l.project_id = p.id and (l.created_by is null or l.updated_by is null);

update app.reviews r
   set created_by = p.owner_id
  from app.projects p
 where r.project_id = p.id and r.created_by is null;

update app.actions a
   set created_by = p.owner_id, updated_by = p.owner_id
  from app.projects p
 where a.project_id = p.id and (a.created_by is null or a.updated_by is null);