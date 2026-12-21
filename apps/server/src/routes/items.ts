import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../lib/http.js";
import { parseId, runIn, zodHook } from "../lib/http.js";
import {
  createItemSchema,
  updateItemSchema,
  listItemsQuerySchema,
} from "../lib/validation.js";
import {
  archiveItem,
  createItem,
  getItemDetail,
  listItemsPage,
  restoreItem,
  startItem,
  updateItem,
} from "../services/item-service.js";
import { registerLogRoutes } from "./logs.js";
import { registerPlanNodeRoutes } from "./plan-nodes.js";
import { registerReviewRoutes } from "./reviews.js";

export function itemRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get(
    "/",
    zValidator("query", listItemsQuerySchema, zodHook),
    async (c) => c.json(await runIn(c, (db) => listItemsPage(db, c.req.valid("query")))),
  );

  router.post(
    "/",
    zValidator("json", createItemSchema, zodHook),
    async (c) =>
      c.json(
        await runIn(c, (db, ctx) => createItem(db, ctx.projectId, c.req.valid("json"))),
        201,
      ),
  );

  router.get("/:id", async (c) =>
    c.json(await runIn(c, (db) => getItemDetail(db, parseId(c.req.param("id"))))),
  );

  router.patch(
    "/:id",
    zValidator("json", updateItemSchema, zodHook),
    async (c) =>
      c.json(
        await runIn(c, (db) =>
          updateItem(db, parseId(c.req.param("id")), c.req.valid("json")),
        ),
      ),
  );

  router.post("/:id/start", async (c) =>
    c.json(await runIn(c, (db) => startItem(db, parseId(c.req.param("id"))))),
  );

  router.post("/:id/archive", async (c) =>
    c.json(await runIn(c, (db) => archiveItem(db, parseId(c.req.param("id"))))),
  );

  router.post("/:id/restore", async (c) =>
    c.json(await runIn(c, (db) => restoreItem(db, parseId(c.req.param("id"))))),
  );

  registerLogRoutes(router);
  registerPlanNodeRoutes(router);
  registerReviewRoutes(router);

  return router;
}
