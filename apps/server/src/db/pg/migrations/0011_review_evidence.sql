alter table app."reviews" add column "evidence" text;--> statement-breakpoint
alter table app."reviews" add constraint "reviews_evidence_check"
  check ("achieved" or "evidence" is null);