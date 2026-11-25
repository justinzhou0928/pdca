CREATE TABLE "organization" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"logo" text,
	"created_at" timestamp NOT NULL,
	"metadata" text
);--> statement-breakpoint
CREATE UNIQUE INDEX "organization_slug_uidx" ON "organization" ("slug");--> statement-breakpoint
CREATE TABLE "member" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"created_at" timestamp NOT NULL
);--> statement-breakpoint
CREATE TABLE "invitation" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"email" text NOT NULL,
	"role" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"inviter_id" text NOT NULL
);--> statement-breakpoint
CREATE INDEX "member_organizationId_idx" ON "member" ("organization_id");--> statement-breakpoint
CREATE INDEX "member_userId_idx" ON "member" ("user_id");--> statement-breakpoint
CREATE INDEX "invitation_organizationId_idx" ON "invitation" ("organization_id");--> statement-breakpoint
CREATE INDEX "invitation_email_idx" ON "invitation" ("email");--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_inviter_id_user_id_fk" FOREIGN KEY ("inviter_id") REFERENCES "user"("id") ON DELETE cascade;--> statement-breakpoint
INSERT INTO "organization" ("id", "name", "slug", "created_at", "metadata")
SELECT "id", "name", 'personal-' || "id", to_timestamp("created_at" / 1000.0), '{"type":"personal"}'
FROM "tenants";--> statement-breakpoint
INSERT INTO "member" ("id", "organization_id", "user_id", "role", "created_at")
SELECT md5("tenant_id" || ':' || "user_id"), "tenant_id", "user_id", "role", to_timestamp("created_at" / 1000.0)
FROM "tenant_members";--> statement-breakpoint
ALTER TABLE "items" DROP CONSTRAINT "items_tenant_id_tenants_id_fk";--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_tenant_id_organization_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "organization"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "logs" DROP CONSTRAINT "logs_tenant_id_tenants_id_fk";--> statement-breakpoint
ALTER TABLE "logs" ADD CONSTRAINT "logs_tenant_id_organization_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "organization"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reviews" DROP CONSTRAINT "reviews_tenant_id_tenants_id_fk";--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_tenant_id_organization_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "organization"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "actions" DROP CONSTRAINT "actions_tenant_id_tenants_id_fk";--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_tenant_id_organization_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "organization"("id") ON DELETE cascade;--> statement-breakpoint
DROP TABLE "tenant_members";--> statement-breakpoint
DROP TABLE "tenants";
