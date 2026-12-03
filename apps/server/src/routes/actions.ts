import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../lib/http.js";
import { parseId, runIn, zodHook } from "../lib/http.js";
import { listActionsQuerySchema } from "../lib/validation.js";
import { convertAction, listActionsPage } from "../services/action-service.js";

export function actionRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get(
    "/",
    zValidator("query", listActionsQuerySchema, zodHook),
    async (c) => {
      const query = c.req.valid("query");
      return c.json(
        await runIn(c, (db) =>
          listActionsPage(db, query.filter ?? "open", query.limit, query.cursor),
        ),
      );
    },
  );

  router.post("/:id/convert", async (c) =>
    c.json(
      await runIn(c, (db, ctx) =>
        convertAction(db, ctx.projectId, parseId(c.req.param("id"))),
      ),
      201,
    ),
  );

  return router;
}
