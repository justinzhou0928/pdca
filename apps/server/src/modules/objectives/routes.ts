import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../../infra/http.js";
import { parseId, runIn, zodHook } from "../../infra/http.js";
import { requireCapability } from "../access/authz.js";
import {
  createCommentSchema,
  createCheckInSchema,
  createObjectiveSchema,
  listObjectivesQuerySchema,
  updateObjectiveSchema,
} from "./schemas.js";
import {
  createObjective,
  getObjective,
  listObjectives,
  reopenObjective,
  updateObjective,
} from "./service.js";
import { listCheckIns, submitCheckIn } from "./checkin-service.js";
import { createWorkItemSchema } from "../work/schemas.js";
import { createWorkItemForObjective, getObjectiveWorkTree } from "../work/service.js";
import { addComment, listObjectiveActivity } from "../timeline/service.js";
import { createRecurringTask } from "../calendar/recurrence-service.js";

export function objectiveRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get(
    "/",
    zValidator("query", listObjectivesQuerySchema, zodHook),
    async (c) =>
      c.json(await runIn(c, (db, ctx) => listObjectives(db, ctx.projectId, c.req.valid("query")))),
  );

  router.post(
    "/",
    zValidator("json", createObjectiveSchema, zodHook),
    async (c) => {
      requireCapability(c.var.pdca.ctx.role, "objective:create");
      return c.json(await runIn(c, (db, ctx) => createObjective(db, ctx, c.req.valid("json"))), 201);
    },
  );

  router.get("/:id", async (c) =>
    c.json(await runIn(c, (db, ctx) => getObjective(db, ctx.projectId, parseId(c.req.param("id"))))),
  );

  router.patch(
    "/:id",
    zValidator("json", updateObjectiveSchema, zodHook),
    async (c) => {
      requireCapability(c.var.pdca.ctx.role, "objective:update");
      return c.json(
        await runIn(c, (db, ctx) =>
          updateObjective(db, ctx, parseId(c.req.param("id")), c.req.valid("json")),
        ),
      );
    },
  );

  router.post("/:id/reopen", async (c) => {
    requireCapability(c.var.pdca.ctx.role, "objective:reopen");
    return c.json(
      await runIn(c, (db, ctx) => reopenObjective(db, ctx, parseId(c.req.param("id")))),
    );
  });

  router.get("/:id/work-items", async (c) =>
    c.json(
      await runIn(c, (db, ctx) => getObjectiveWorkTree(db, ctx.projectId, parseId(c.req.param("id")))),
    ),
  );

  router.post(
    "/:id/work-items",
    zValidator("json", createWorkItemSchema, zodHook),
    async (c) => {
      requireCapability(c.var.pdca.ctx.role, "work_item:create");
      const input = c.req.valid("json");
      const objectiveId = parseId(c.req.param("id"));
      return c.json(
        await runIn(c, (db, ctx) =>
          input.recurrence
            ? createRecurringTask(db, ctx, { ...input, objectiveId })
            : createWorkItemForObjective(db, ctx, objectiveId, input),
        ),
        201,
      );
    },
  );

  router.get("/:id/check-ins", async (c) =>
    c.json(await runIn(c, (db, ctx) => listCheckIns(db, ctx.projectId, parseId(c.req.param("id"))))),
  );

  router.post(
    "/:id/check-ins",
    zValidator("json", createCheckInSchema, zodHook),
    async (c) => {
      requireCapability(c.var.pdca.ctx.role, "objective:checkin");
      return c.json(
        await runIn(c, (db, ctx) =>
          submitCheckIn(db, ctx, parseId(c.req.param("id")), c.req.valid("json")),
        ),
        201,
      );
    },
  );

  router.get("/:id/activity", async (c) =>
    c.json(
      await runIn(c, (db, ctx) => listObjectiveActivity(db, ctx.projectId, parseId(c.req.param("id")))),
    ),
  );

  router.post(
    "/:id/comments",
    zValidator("json", createCommentSchema, zodHook),
    async (c) => {
      requireCapability(c.var.pdca.ctx.role, "objective:comment");
      return c.json(
        await runIn(c, (db, ctx) =>
          addComment(
            db,
            ctx.projectId,
            ctx.userId,
            parseId(c.req.param("id")),
            c.req.valid("json").body,
          ),
        ),
        201,
      );
    },
  );

  return router;
}
