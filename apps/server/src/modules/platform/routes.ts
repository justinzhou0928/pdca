import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { PgPool } from "../../infra/db.js";
import type { AppEnv } from "../../infra/http.js";
import { zodHook } from "../../infra/http.js";
import {
  adminAuditLog,
  adminOverview,
  adminProjects,
  adminUsers,
  setProjectArchived,
  transferProjectOwner,
} from "./service.js";

const transferSchema = z.object({
  email: z.string().trim().email("邮箱格式不正确").max(254),
});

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
    "/projects/:id/transfer",
    zValidator("json", transferSchema, zodHook),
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
