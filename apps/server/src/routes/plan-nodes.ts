import { zValidator } from "@hono/zod-validator";
import type { Hono } from "hono";
import type { AppEnv } from "../lib/http.js";
import { parseId, runIn, zodHook } from "../lib/http.js";
import {
  createPlanNodeSchema,
  reorderPlanNodesSchema,
  updatePlanNodeSchema,
} from "../lib/validation.js";
import {
  createPlanNode,
  deletePlanNode,
  getPlanTree,
  reorderPlanNodes,
  updatePlanNode,
} from "../services/plan-node-service.js";

/** P：方案与节点，挂在 /api/items/:id/plan-tree 与 /api/items/:id/plan-nodes */
export function registerPlanNodeRoutes(router: Hono<AppEnv>): void {
  router.get("/:id/plan-tree", async (c) =>
    c.json(await runIn(c, (db) => getPlanTree(db, parseId(c.req.param("id"))))),
  );

  router.post(
    "/:id/plan-nodes",
    zValidator("json", createPlanNodeSchema, zodHook),
    async (c) =>
      c.json(
        await runIn(c, (db, ctx) =>
          createPlanNode(db, ctx.projectId, parseId(c.req.param("id")), c.req.valid("json")),
        ),
        201,
      ),
  );

  router.post(
    "/:id/plan-nodes/reorder",
    zValidator("json", reorderPlanNodesSchema, zodHook),
    async (c) =>
      c.json(
        await runIn(c, (db) =>
          reorderPlanNodes(db, parseId(c.req.param("id")), c.req.valid("json")),
        ),
      ),
  );

  router.patch(
    "/:id/plan-nodes/:nodeId",
    zValidator("json", updatePlanNodeSchema, zodHook),
    async (c) =>
      c.json(
        await runIn(c, (db, ctx) =>
          updatePlanNode(
            db,
            ctx.projectId,
            parseId(c.req.param("id")),
            parseId(c.req.param("nodeId")),
            c.req.valid("json"),
          ),
        ),
      ),
  );

  router.delete("/:id/plan-nodes/:nodeId", async (c) =>
    c.json(
      await runIn(c, (db, ctx) =>
        deletePlanNode(db, ctx.projectId, parseId(c.req.param("id")), parseId(c.req.param("nodeId"))),
      ),
    ),
  );
}
