import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../lib/http.js";
import { runIn, zodHook } from "../lib/http.js";
import { weeklyQuerySchema } from "../lib/validation.js";
import { getClosureSummary } from "../services/closure-service.js";
import { getTodayDashboard } from "../services/dashboard-service.js";
import {
  getCheckQueue,
  getExecutionBoard,
  getStageCounts,
} from "../services/stage-service.js";
import { getWeeklyDashboard } from "../services/weekly-service.js";

export function dashboardRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  router.get("/stages", async (c) => c.json(await runIn(c, (db) => getStageCounts(db))));
  router.get("/execution", async (c) => c.json(await runIn(c, (db) => getExecutionBoard(db))));
  router.get("/check-queue", async (c) => c.json(await runIn(c, (db) => getCheckQueue(db))));
  router.get("/today", async (c) => c.json(await runIn(c, (db) => getTodayDashboard(db))));
  router.get("/closure", async (c) => c.json(await runIn(c, (db) => getClosureSummary(db))));
  router.get(
    "/weekly",
    zValidator("query", weeklyQuerySchema, zodHook),
    async (c) =>
      c.json(await runIn(c, (db) => getWeeklyDashboard(db, c.req.valid("query").week))),
  );
  return router;
}
