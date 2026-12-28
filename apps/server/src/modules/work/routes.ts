import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../../infra/http.js";
import { parseId, runIn, zodHook } from "../../infra/http.js";
import { requireCapability } from "../access/authz.js";
import {
  createGlobalWorkItemSchema,
  createWorklogSchema,
  listWorkItemsQuerySchema,
  reorderWorkItemsSchema,
  updateWorkItemSchema,
} from "./schemas.js";
import {
  createStandaloneWorkItem,
  createWorkItemForObjective,
  getWorkItem,
  listWorkItems,
  reorderWorkItems,
} from "./service.js";
import { updateWorkItem } from "./update-service.js";
import { addWorklog } from "./worklog-service.js";
import { createRecurringTask } from "../calendar/recurrence-service.js";

export function workRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get(
    "/",
    zValidator("query", listWorkItemsQuerySchema, zodHook),
    async (c) =>
      c.json(await runIn(c, (db, ctx) => listWorkItems(db, ctx.projectId, c.req.valid("query")))),
  );

  router.post(
    "/",
    zValidator("json", createGlobalWorkItemSchema, zodHook),
    async (c) => {
      requireCapability(c.var.pdca.ctx.role, "work_item:create");
      const input = c.req.valid("json");
      return c.json(
        await runIn(c, (db, ctx) =>
          input.recurrence
            ? createRecurringTask(db, ctx, input)
            : input.objectiveId != null
              ? createWorkItemForObjective(db, ctx, input.objectiveId, input)
              : createStandaloneWorkItem(db, ctx, input),
        ),
        201,
      );
    },
  );

  router.post(
    "/reorder",
    zValidator("json", reorderWorkItemsSchema, zodHook),
    async (c) => {
      requireCapability(c.var.pdca.ctx.role, "work_item:reorder");
      await runIn(c, (db, ctx) => reorderWorkItems(db, ctx, c.req.valid("json")));
      return c.body(null, 204);
    },
  );

  router.get("/:id", async (c) =>
    c.json(await runIn(c, (db, ctx) => getWorkItem(db, ctx.projectId, parseId(c.req.param("id"))))),
  );

  router.patch(
    "/:id",
    zValidator("json", updateWorkItemSchema, zodHook),
    async (c) => {
      requireCapability(c.var.pdca.ctx.role, "work_item:update");
      return c.json(
        await runIn(c, (db, ctx) =>
          updateWorkItem(db, ctx, parseId(c.req.param("id")), c.req.valid("json")),
        ),
      );
    },
  );

  router.post(
    "/:id/worklogs",
    zValidator("json", createWorklogSchema, zodHook),
    async (c) => {
      requireCapability(c.var.pdca.ctx.role, "work_item:worklog");
      return c.json(
        await runIn(c, (db, ctx) =>
          addWorklog(db, ctx, parseId(c.req.param("id")), c.req.valid("json")),
        ),
        201,
      );
    },
  );

  return router;
}
