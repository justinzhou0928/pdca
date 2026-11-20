import { Hono } from "hono";
import type { AppEnv } from "../lib/http.js";
import { runIn } from "../lib/http.js";
import { exportAll } from "../services/export-service.js";

export function dataRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  router.get("/export", async (c) => c.json(await runIn(c, (db) => exportAll(db))));
  return router;
}
