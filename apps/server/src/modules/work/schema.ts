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
import { user } from "../identity/schema.js";
import { checkIns } from "../objectives/schema.js";

export const workItems = pgSchema("app").table(
  "work_items",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    objectiveId: integer("objective_id"),
    parentId: integer("parent_id").references((): AnyPgColumn => workItems.id, {
      onDelete: "cascade",
    }),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status", { enum: ["todo", "doing", "done", "cancelled"] })
      .notNull()
      .default("todo"),
    ownerId: text("owner_id").references(() => user.id, { onDelete: "set null" }),
    dueAt: timestamp("due_at", { withTimezone: true }),
    allDay: boolean("all_day").notNull().default(true),
    reminderOffsetsMinutes: jsonb("reminder_offsets_minutes")
      .$type<number[]>()
      .notNull()
      .default([]),
    recurrenceSeriesId: uuid("recurrence_series_id"),
    occurrenceAt: timestamp("occurrence_at", { withTimezone: true }),
    position: integer("position").notNull().default(0),
    originCheckInId: integer("origin_check_in_id").references(() => checkIns.id, {
      onDelete: "set null",
    }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("work_items_project_id_id_uidx").on(table.projectId, table.id),
    uniqueIndex("work_items_series_occurrence_uidx").on(
      table.recurrenceSeriesId,
      table.occurrenceAt,
    ),
    index("work_items_project_series_idx").on(table.projectId, table.recurrenceSeriesId),
    index("work_items_objective_position_idx").on(
      table.projectId,
      table.objectiveId,
      table.position,
    ),
    index("work_items_parent_position_idx").on(table.projectId, table.parentId, table.position),
    index("work_items_owner_idx").on(table.projectId, table.ownerId),
    index("work_items_due_idx").on(table.projectId, table.dueAt),
  ],
);

export const worklogs = pgSchema("app").table(
  "worklogs",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    workItemId: integer("work_item_id").notNull(),
    minutes: integer("minutes").notNull(),
    note: text("note"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("worklogs_item_occurred_idx").on(table.projectId, table.workItemId, table.occurredAt),
  ],
);
