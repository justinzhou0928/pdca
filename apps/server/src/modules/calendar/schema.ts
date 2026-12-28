import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "../identity/schema.js";

const calendarSchema = pgSchema("app");

export const recurringTaskSeries = calendarSchema.table(
  "recurring_task_series",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").notNull(),
    objectiveId: integer("objective_id"),
    title: text("title").notNull(),
    description: text("description"),
    ownerId: text("owner_id").references(() => user.id, { onDelete: "set null" }),
    rrule: text("rrule").notNull(),
    timezone: text("timezone").notNull().default("Asia/Shanghai"),
    dtstart: timestamp("dtstart", { withTimezone: true }).notNull(),
    allDay: boolean("all_day").notNull().default(true),
    reminderOffsetsMinutes: jsonb("reminder_offsets_minutes")
      .$type<number[]>()
      .notNull()
      .default([]),
    active: boolean("active").notNull().default(true),
    materializedUntil: timestamp("materialized_until", { withTimezone: true }).notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("recurring_task_series_project_active_idx").on(table.projectId, table.active)],
);

export const reminders = calendarSchema.table(
  "reminders",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    projectId: uuid("project_id").notNull(),
    workItemId: integer("work_item_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    offsetMinutes: integer("offset_minutes").notNull(),
    remindAt: timestamp("remind_at", { withTimezone: true }).notNull(),
    status: text("status", { enum: ["pending", "read"] })
      .notNull()
      .default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("reminders_schedule_uidx").on(table.workItemId, table.userId, table.offsetMinutes),
    index("reminders_project_user_remind_idx").on(table.projectId, table.userId, table.remindAt),
    index("reminders_work_item_idx").on(table.workItemId),
  ],
);
