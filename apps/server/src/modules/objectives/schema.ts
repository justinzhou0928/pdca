import {
  doublePrecision,
  index,
  integer,
  pgSchema,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "../identity/schema.js";

export const objectives = pgSchema("app").table(
  "objectives",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    successCriteria: text("success_criteria").notNull(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    reviewerId: text("reviewer_id").references(() => user.id, { onDelete: "set null" }),
    dueAt: timestamp("due_at", { withTimezone: true }),
    nextCheckAt: timestamp("next_check_at", { withTimezone: true }),
    checkinCadenceDays: integer("checkin_cadence_days").notNull().default(7),
    status: text("status", {
      enum: ["on_track", "caution", "off_track", "achieved", "cancelled"],
    })
      .notNull()
      .default("on_track"),
    priority: text("priority", { enum: ["p1", "p2", "p3"] })
      .notNull()
      .default("p2"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedBy: text("closed_by").references(() => user.id, { onDelete: "set null" }),
    retrospective: text("retrospective"),
    metricName: text("metric_name"),
    metricUnit: text("metric_unit"),
    metricDirection: text("metric_direction", {
      enum: ["lower_is_better", "higher_is_better"],
    }),
    metricBaseline: doublePrecision("metric_baseline"),
    metricTarget: doublePrecision("metric_target"),
    metricCurrent: doublePrecision("metric_current"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("objectives_project_id_id_uidx").on(table.projectId, table.id),
    index("objectives_project_status_idx").on(table.projectId, table.status),
    index("objectives_project_next_check_idx").on(table.projectId, table.nextCheckAt),
    index("objectives_project_owner_idx").on(table.projectId, table.ownerId),
  ],
);

export const checkIns = pgSchema("app").table(
  "check_ins",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    objectiveId: integer("objective_id").notNull(),
    status: text("status", { enum: ["on_track", "caution", "off_track"] }).notNull(),
    result: text("result").notNull(),
    blockers: text("blockers"),
    nextStep: text("next_step"),
    decision: text("decision", {
      enum: ["continue", "adjust", "complete", "stop"],
    }).notNull(),
    metricValue: doublePrecision("metric_value"),
    workDone: integer("work_done").notNull().default(0),
    workTotal: integer("work_total").notNull().default(0),
    retrospective: text("retrospective"),
    clientRequestId: text("client_request_id"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("check_ins_objective_created_idx").on(table.objectiveId, table.createdAt),
    index("check_ins_project_created_idx").on(table.projectId, table.createdAt),
    uniqueIndex("check_ins_objective_request_uidx").on(table.objectiveId, table.clientRequestId),
  ],
);
