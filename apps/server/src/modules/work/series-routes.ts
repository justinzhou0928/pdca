import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../../infra/http.js";
import { runIn, zodHook } from "../../infra/http.js";
import { requireCapability } from "../access/authz.js";
import { updateRecurringSeriesSchema } from "./schemas.js";
import {
  getRecurringSeries,
  stopRecurringSeries,
  updateRecurringSeries,
} from "./recurring-series-service.js";

export function recurringSeriesRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get("/:id", async (c) =>
    c.json(await runIn(c, (db, ctx) => getRecurringSeries(db, ctx, c.req.param("id")))),
  );

  router.patch("/:id", zValidator("json", updateRecurringSeriesSchema, zodHook), async (c) => {
    requireCapability(c.var.pdca.ctx.role, "work_item:update");
    return c.json(
      await runIn(c, (db, ctx) =>
        updateRecurringSeries(db, ctx, c.req.param("id"), c.req.valid("json")),
      ),
    );
  });

  router.post("/:id/stop", async (c) => {
    requireCapability(c.var.pdca.ctx.role, "work_item:update");
    return c.json(await runIn(c, (db, ctx) => stopRecurringSeries(db, ctx, c.req.param("id"))));
  });

  return router;
}
