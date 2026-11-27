import { sql } from "drizzle-orm";
import {
  boolean,
  bigserial,
  index,
  integer,
  jsonb,
  pgSchema,
  serial,
  text,
  timestamp,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { organization } from "./auth-schema.js";

/**
 * 多租户领域模型（PostgreSQL）。
 * 所有业务表都带 tenant_id，隔离由数据库 RLS 强制，应用层过滤只是第一道。
 * 时间统一用 timestamptz；tenant_id 指向 tenancy.organization，删除租户被 RESTRICT 阻止。
 */

export const appSchema = pgSchema("app");

export const items = appSchema.table(
  "items",
  {
    id: serial("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    goal: text("goal"),
    status: text("status", { enum: ["plan", "doing", "done"] })
      .notNull()
      .default("plan"),
    priority: integer("priority").notNull().default(2),
    dueAt: timestamp("due_at", { withTimezone: true }),
    tags: jsonb("tags").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    carriedFromItemId: integer("carried_from_item_id").references(
      (): AnyPgColumn => items.id,
      { onDelete: "set null" },
    ),
  },
  (table) => [
    index("items_tenant_idx").on(table.tenantId),
    index("items_tenant_updated_idx").on(table.tenantId, table.updatedAt),
  ],
);

export const logs = appSchema.table(
  "logs",
  {
    id: serial("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    minutes: integer("minutes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("logs_tenant_item_idx").on(table.tenantId, table.itemId)],
);

export const reviews = appSchema.table(
  "reviews",
  {
    id: serial("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    achieved: boolean("achieved").notNull(),
    evidence: text("evidence"),
    gap: text("gap"),
    reason: text("reason"),
    nextAction: text("next_action"),
    outcome: text("outcome", { enum: ["carryOver", "continue", "abandon"] }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("reviews_tenant_idx").on(table.tenantId)],
);

export const actions = appSchema.table(
  "actions",
  {
    id: serial("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    reviewId: integer("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    convertedToItemId: integer("converted_to_item_id").references(() => items.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("actions_tenant_idx").on(table.tenantId)],
);

/** 管理员操作审计：只允许平台管理员读写，不进入普通业务查询。 */
export const adminAuditEvents = appSchema.table(
  "admin_audit_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    actorId: text("actor_id").notNull(),
    actorEmail: text("actor_email").notNull(),
    action: text("action").notNull(),
    targetUserId: text("target_user_id"),
    targetEmail: text("target_email"),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("admin_audit_created_idx").on(table.createdAt)],
);

export type ItemRow = typeof items.$inferSelect;
export type NewItemRow = typeof items.$inferInsert;
export type LogRow = typeof logs.$inferSelect;
export type ReviewRow = typeof reviews.$inferSelect;
export type ActionRow = typeof actions.$inferSelect;
export type AdminAuditEventRow = typeof adminAuditEvents.$inferSelect;
