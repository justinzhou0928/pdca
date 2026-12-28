import {
  bigserial,
  index,
  integer,
  jsonb,
  pgSchema,
  serial,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "../identity/schema.js";
import { objectives } from "../objectives/schema.js";
import { workItems } from "../work/schema.js";

export const comments = pgSchema("app").table(
  "comments",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    objectiveId: integer("objective_id").notNull(),
    authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("comments_objective_created_idx").on(table.projectId, table.objectiveId, table.createdAt),
  ],
);

export const activities = pgSchema("app").table(
  "activities",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    projectId: uuid("project_id").notNull(),
    objectiveId: integer("objective_id").references(() => objectives.id, { onDelete: "cascade" }),
    workItemId: integer("work_item_id").references(() => workItems.id, { onDelete: "set null" }),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    kind: text("kind").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("activities_objective_created_idx").on(
      table.projectId,
      table.objectiveId,
      table.createdAt,
    ),
    index("activities_created_idx").on(table.projectId, table.createdAt),
  ],
);
