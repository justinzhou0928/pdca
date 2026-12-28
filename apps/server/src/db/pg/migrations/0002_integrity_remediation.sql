-- Bounded recurrence materialization, idempotent check-ins, and stable reminder identities.

alter table app.recurring_task_series
  add column materialized_until timestamptz;
--> statement-breakpoint
update app.recurring_task_series s
   set materialized_until = greatest(
     s.dtstart,
     now() + interval '90 days',
     coalesce(
       (select max(w.occurrence_at) from app.work_items w where w.recurrence_series_id = s.id),
       s.dtstart
     )
   );
--> statement-breakpoint
alter table app.recurring_task_series
  alter column materialized_until set not null;
--> statement-breakpoint

alter table app.check_ins
  add column client_request_id text;
--> statement-breakpoint
create unique index check_ins_objective_request_uidx
  on app.check_ins (objective_id, client_request_id);
--> statement-breakpoint

with ranked as (
  select id,
         row_number() over (
           partition by work_item_id, user_id, offset_minutes
           order by updated_at desc, id desc
         ) as row_number
    from app.reminders
)
delete from app.reminders r
 using ranked
 where r.id = ranked.id
   and ranked.row_number > 1;
--> statement-breakpoint
alter table app.reminders
  drop constraint reminders_unique;
--> statement-breakpoint
create unique index reminders_schedule_uidx
  on app.reminders (work_item_id, user_id, offset_minutes);
--> statement-breakpoint

alter table app.activities
  add constraint activities_objective_fk
  foreign key (objective_id) references app.objectives(id) on delete cascade;
