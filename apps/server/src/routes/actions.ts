import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../lib/http.js";
import { parseId, runIn, zodHook } from "../lib/http.js";
import { listActionsQuerySchema } from "../lib/validation.js";
import { convertAction, listActions } from "../services/action-service.js";

export function actionRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get(
    "/",
    zValidator("query", listActionsQuerySchema, zodHook),
    async (c) =>
      c.json(await runIn(c, (db) => listActions(db, c.req.valid("query").filter ?? "open"))),
  );

  router.post("/:id/convert", async (c) =>
    c.json(
      await runIn(c, (db, ctx) =>
        convertAction(db, ctx.tenantId, parseId(c.req.param("id"))),
      ),
      201,
    ),
  );

  return router;
}
