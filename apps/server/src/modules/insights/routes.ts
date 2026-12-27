import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../../infra/http.js";
import { runIn, zodHook } from "../../infra/http.js";
import { getTodayDashboard, getWeeklyDashboard } from "./service.js";
import { weeklyQuerySchema } from "./schemas.js";

export function insightsRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get("/today", async (c) =>
    c.json(await runIn(c, (db, ctx) => getTodayDashboard(db, ctx.projectId))),
  );

  router.get(
    "/weekly",
    zValidator("query", weeklyQuerySchema, zodHook),
    async (c) =>
      c.json(
        await runIn(c, (db, ctx) =>
          getWeeklyDashboard(db, ctx.projectId, c.req.valid("query").week),
        ),
      ),
  );

  return router;
}
