import { zValidator } from "@hono/zod-validator";
import type { Hono } from "hono";
import type { AppEnv } from "../lib/http.js";
import { parseId, runIn, zodHook } from "../lib/http.js";
import { createLogSchema } from "../lib/validation.js";
import { addLog, listLogs } from "../services/item-service.js";

/** Do：执行流水，挂在 /api/items/:id/logs */
export function registerLogRoutes(router: Hono<AppEnv>): void {
  router.get("/:id/logs", async (c) =>
    c.json(await runIn(c, (db) => listLogs(db, parseId(c.req.param("id"))))),
  );

  router.post(
    "/:id/logs",
    zValidator("json", createLogSchema, zodHook),
    async (c) =>
      c.json(
        await runIn(c, (db, ctx) =>
          addLog(db, ctx.tenantId, parseId(c.req.param("id")), c.req.valid("json")),
        ),
        201,
      ),
  );
}
