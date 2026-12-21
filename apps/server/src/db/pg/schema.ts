import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgSchema,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema.js";

/**
 * 业务边界是 project，不是身份账号。
 * 所有业务表都带 project_id，隔离由数据库 RLS 强制，应用层先做成员校验。
 * 项目/成员表由服务层通过 pdca_auth 访问，业务数据通过 pdca_app 访问。
 */
export const appSchema = pgSchema("app");

export const projects = appSchema.table(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    visibility: text("visibility", { enum: ["private", "shared"] })
      .notNull()
      .default("private"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (table) => [index("projects_owner_idx").on(table.ownerId)],
);

export const projectMembers = appSchema.table(
  "project_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role", { enum: ["owner", "editor", "viewer"] })
      .notNull()
      .default("viewer"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("project_members_project_email_uidx").on(table.projectId, table.email),
    index("project_members_project_idx").on(table.projectId),
    index("project_members_user_idx").on(table.userId),
  ],
);

export const items = appSchema.table(
  "items",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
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
    index("items_project_idx").on(table.projectId),
    index("items_project_updated_idx").on(table.projectId, table.updatedAt),
  ],
);

export const planNodes = appSchema.table(
  "plan_nodes",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    parentId: integer("parent_id").references((): AnyPgColumn => planNodes.id, {
      onDelete: "cascade",
    }),
    kind: text("kind", { enum: ["node", "plan"] }).notNull(),
    title: text("title").notNull(),
    position: integer("position").notNull(),
    done: boolean("done").notNull().default(false),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("plan_nodes_project_item_idx").on(table.projectId, table.itemId, table.position),
    index("plan_nodes_parent_idx").on(table.parentId),
  ],
);

export const logs = appSchema.table(
  "logs",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    minutes: integer("minutes"),
    kind: text("kind", { enum: ["manual", "node"] }).notNull().default("manual"),
    planNodeId: integer("plan_node_id").references((): AnyPgColumn => planNodes.id, {
      onDelete: "set null",
    }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("logs_project_item_idx").on(table.projectId, table.itemId)],
);

export const reviews = appSchema.table(
  "reviews",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    achieved: boolean("achieved").notNull(),
    evidence: text("evidence"),
    gap: text("gap"),
    reason: text("reason"),
    nextAction: text("next_action"),
    outcome: text("outcome", { enum: ["carryOver", "continue", "abandon"] }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("reviews_project_idx").on(table.projectId)],
);

export const actions = appSchema.table(
  "actions",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    reviewId: integer("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    convertedToItemId: integer("converted_to_item_id").references(() => items.id, {
      onDelete: "set null",
    }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("actions_project_idx").on(table.projectId)],
);

export type ItemRow = typeof items.$inferSelect;
export type NewItemRow = typeof items.$inferInsert;
export type LogRow = typeof logs.$inferSelect;
export type PlanNodeRow = typeof planNodes.$inferSelect;
export type ReviewRow = typeof reviews.$inferSelect;
export type ActionRow = typeof actions.$inferSelect;
