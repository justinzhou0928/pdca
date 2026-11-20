ALTER TABLE "items" ALTER COLUMN "due_at" TYPE timestamptz USING to_timestamp("due_at" / 1000.0);--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "created_at" TYPE timestamptz USING to_timestamp("created_at" / 1000.0);--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "updated_at" TYPE timestamptz USING to_timestamp("updated_at" / 1000.0);--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "archived_at" TYPE timestamptz USING to_timestamp("archived_at" / 1000.0);--> statement-breakpoint
ALTER TABLE "logs" ALTER COLUMN "created_at" TYPE timestamptz USING to_timestamp("created_at" / 1000.0);--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "created_at" TYPE timestamptz USING to_timestamp("created_at" / 1000.0);--> statement-breakpoint
ALTER TABLE "actions" ALTER COLUMN "created_at" TYPE timestamptz USING to_timestamp("created_at" / 1000.0);
