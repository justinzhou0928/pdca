import { zValidator } from "@hono/zod-validator";
import type { Hono } from "hono";
import type { AppEnv } from "../lib/http.js";
import { parseId, runIn, zodHook } from "../lib/http.js";
import { createLogSchema, updateLogSchema } from "../lib/validation.js";
import { addLog, deleteLog, listLogs, updateLog } from "../services/item-service.js";

/** Do：执行记录，挂在 /api/items/:id/logs */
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
          addLog(db, ctx.projectId, parseId(c.req.param("id")), c.req.valid("json")),
        ),
        201,
      ),
  );

  router.patch(
    "/:id/logs/:logId",
    zValidator("json", updateLogSchema, zodHook),
    async (c) =>
      c.json(
        await runIn(c, (db) =>
          updateLog(
            db,
            parseId(c.req.param("id")),
            parseId(c.req.param("logId")),
            c.req.valid("json"),
          ),
        ),
      ),
  );

  router.delete("/:id/logs/:logId", async (c) =>
    c.json(
      await runIn(c, (db) =>
        deleteLog(db, parseId(c.req.param("id")), parseId(c.req.param("logId"))),
      ),
    ),
  );
}
