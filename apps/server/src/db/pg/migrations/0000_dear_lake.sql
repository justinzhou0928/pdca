CREATE TABLE "actions" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"review_id" integer NOT NULL,
	"content" text NOT NULL,
	"converted_to_item_id" integer,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "items" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"title" text NOT NULL,
	"goal" text,
	"status" text DEFAULT 'plan' NOT NULL,
	"priority" integer DEFAULT 2 NOT NULL,
	"due_at" bigint,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"archived_at" bigint,
	"carried_from_item_id" integer
);
--> statement-breakpoint
CREATE TABLE "logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"item_id" integer NOT NULL,
	"content" text NOT NULL,
	"minutes" integer,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"item_id" integer NOT NULL,
	"achieved" boolean NOT NULL,
	"gap" text,
	"reason" text,
	"next_action" text,
	"outcome" text,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tenant_members" (
	"tenant_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "tenant_members_tenant_id_user_id_pk" PRIMARY KEY("tenant_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "tenants" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"name" text NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_converted_to_item_id_items_id_fk" FOREIGN KEY ("converted_to_item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_carried_from_item_id_items_id_fk" FOREIGN KEY ("carried_from_item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logs" ADD CONSTRAINT "logs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logs" ADD CONSTRAINT "logs_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_members" ADD CONSTRAINT "tenant_members_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "actions_tenant_idx" ON "actions" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "items_tenant_idx" ON "items" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "items_tenant_updated_idx" ON "items" USING btree ("tenant_id","updated_at");--> statement-breakpoint
CREATE INDEX "logs_tenant_item_idx" ON "logs" USING btree ("tenant_id","item_id");--> statement-breakpoint
CREATE INDEX "reviews_tenant_idx" ON "reviews" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "tenant_members_tenant_idx" ON "tenant_members" USING btree ("tenant_id");

ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenants" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tenants_tenant_isolation" ON "tenants" FOR ALL
  USING ("id" = current_setting('app.tenant_id', true)
    OR current_setting('app.is_platform_admin', true) = 'on')
  WITH CHECK (current_setting('app.is_platform_admin', true) = 'on');--> statement-breakpoint
ALTER TABLE "tenant_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenant_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tenant_members_tenant_isolation" ON "tenant_members" FOR ALL
  USING ("tenant_id" = current_setting('app.tenant_id', true)
    OR current_setting('app.is_platform_admin', true) = 'on')
  WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true)
    OR current_setting('app.is_platform_admin', true) = 'on');--> statement-breakpoint
ALTER TABLE "items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "items_tenant_isolation" ON "items" FOR ALL
  USING ("tenant_id" = current_setting('app.tenant_id', true)
    OR current_setting('app.is_platform_admin', true) = 'on')
  WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true)
    OR current_setting('app.is_platform_admin', true) = 'on');--> statement-breakpoint
ALTER TABLE "logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "logs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "logs_tenant_isolation" ON "logs" FOR ALL
  USING ("tenant_id" = current_setting('app.tenant_id', true)
    OR current_setting('app.is_platform_admin', true) = 'on')
  WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true)
    OR current_setting('app.is_platform_admin', true) = 'on');--> statement-breakpoint
ALTER TABLE "reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reviews" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "reviews_tenant_isolation" ON "reviews" FOR ALL
  USING ("tenant_id" = current_setting('app.tenant_id', true)
    OR current_setting('app.is_platform_admin', true) = 'on')
  WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true)
    OR current_setting('app.is_platform_admin', true) = 'on');--> statement-breakpoint
ALTER TABLE "actions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "actions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "actions_tenant_isolation" ON "actions" FOR ALL
  USING ("tenant_id" = current_setting('app.tenant_id', true)
    OR current_setting('app.is_platform_admin', true) = 'on')
  WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true)
    OR current_setting('app.is_platform_admin', true) = 'on');--> statement-breakpoint