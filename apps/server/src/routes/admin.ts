import { Hono } from "hono";
import type { AppEnv } from "../lib/http.js";
import { forbidden } from "../lib/errors.js";
import { deleteUser, previewUserDeletion } from "../services/user-admin-service.js";

function requireAdmin(c: { var: { pdca: { user: { role: string | null } } } }): void {
  if (c.var.pdca.user.role !== "admin") {
    throw forbidden("FORBIDDEN", "需要平台管理员权限");
  }
}

export function adminRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get("/users/:id/deletion-preview", async (c) => {
    requireAdmin(c);
    const { pool, user } = c.var.pdca;
    return c.json(await previewUserDeletion(pool, user.id, c.req.param("id")));
  });

  router.delete("/users/:id", async (c) => {
    requireAdmin(c);
    const { pool, user } = c.var.pdca;
    const force = c.req.query("force") === "true";
    return c.json(await deleteUser(pool, user.id, c.req.param("id"), force));
  });

  return router;
}