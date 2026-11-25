create index if not exists "reviews_tenant_item_idx" on app."reviews" ("tenant_id","item_id");--> statement-breakpoint
create index if not exists "actions_tenant_review_idx" on app."actions" ("tenant_id","review_id");--> statement-breakpoint
create index if not exists "items_tenant_status_due_idx" on app."items" ("tenant_id","status","due_at");--> statement-breakpoint
alter table app."items" add constraint "items_status_check" check ("status" in ('plan','doing','done'));--> statement-breakpoint
alter table app."items" add constraint "items_priority_check" check ("priority" between 1 and 3);--> statement-breakpoint
alter table app."items" add constraint "items_title_check" check (length(btrim("title")) > 0);--> statement-breakpoint
alter table app."items" add constraint "items_done_not_archived_check" check ("archived_at" is null or "status" <> 'done');--> statement-breakpoint
alter table app."logs" add constraint "logs_minutes_check" check ("minutes" is null or ("minutes" >= 0 and "minutes" <= 1440));--> statement-breakpoint
alter table app."reviews" add constraint "reviews_outcome_check" check ("outcome" is null or "outcome" in ('carryOver','continue','abandon'));--> statement-breakpoint
alter table app."reviews" add constraint "reviews_unmet_outcome_check" check ("achieved" or "outcome" is not null) not valid;--> statement-breakpoint
alter table app."actions" add constraint "actions_content_check" check (length(btrim("content")) > 0);