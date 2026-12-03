import { Hono } from "hono";
import type { PgPool } from "../db/pg/client.js";
import type { AppEnv } from "../lib/http.js";
import { zodHook } from "../lib/http.js";
import { transferProjectOwnerSchema } from "../lib/validation.js";
import { zValidator } from "@hono/zod-validator";
import {
  adminAuditLog,
  adminOverview,
  adminProjects,
  adminUsers,
  setProjectArchived,
  transferProjectOwner,
} from "../services/admin-service.js";

export function adminRoutes(pool: PgPool): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get("/overview", async (c) => c.json(await adminOverview(pool, c.var.user)));
  router.get("/users", async (c) => c.json(await adminUsers(pool, c.var.user)));
  router.get("/projects", async (c) => c.json(await adminProjects(pool, c.var.user)));
  router.get("/audit", async (c) => c.json(await adminAuditLog(pool, c.var.user)));

  router.post("/projects/:id/archive", async (c) => {
    return c.json(await setProjectArchived(pool, c.var.user, c.req.param("id")!, true));
  });

  router.post("/projects/:id/restore", async (c) => {
    return c.json(await setProjectArchived(pool, c.var.user, c.req.param("id")!, false));
  });

  router.post(
    "/projects/:id/transfer",
    zValidator("json", transferProjectOwnerSchema, zodHook),
    async (c) =>
      c.json(
        await transferProjectOwner(
          pool,
          c.var.user,
          c.req.param("id")!,
          c.req.valid("json").email,
        ),
      ),
  );

  return router;
}