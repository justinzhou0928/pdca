import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { PgPool } from "../../infra/db.js";
import type { AppEnv } from "../../infra/http.js";
import { zodHook } from "../../infra/http.js";
import {
  adminAuditLog,
  adminOverview,
  adminProjects,
  adminUsers,
  setProjectArchived,
} from "./service.js";
import { requestProjectTransfer } from "./transfer-service.js";
import { transferRequestSchema } from "./schemas.js";

export function platformRoutes(pool: PgPool): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get("/overview", async (c) => c.json(await adminOverview(pool, c.var.user)));
  router.get("/users", async (c) => c.json(await adminUsers(pool, c.var.user)));
  router.get("/projects", async (c) => c.json(await adminProjects(pool, c.var.user)));
  router.get("/audit", async (c) => c.json(await adminAuditLog(pool, c.var.user)));

  router.post("/projects/:id/archive", async (c) =>
    c.json(await setProjectArchived(pool, c.var.user, c.req.param("id")!, true)),
  );
  router.post("/projects/:id/restore", async (c) =>
    c.json(await setProjectArchived(pool, c.var.user, c.req.param("id")!, false)),
  );
  router.post(
    "/projects/:id/transfer-request",
    zValidator("json", transferRequestSchema, zodHook),
    async (c) =>
      c.json(
        await requestProjectTransfer(
          pool,
          c.var.user,
          c.req.param("id")!,
          c.req.valid("json").userId,
        ),
        201,
      ),
  );

  return router;
}
