import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { PgPool } from "../db/pg/client.js";
import type { AppEnv } from "../lib/http.js";
import { zodHook } from "../lib/http.js";
import {
  createProjectSchema,
  inviteProjectMemberSchema,
  updateProjectSchema,
} from "../lib/validation.js";
import {
  createProject,
  getProject,
  inviteMember,
  listProjects,
  removeMember,
  updateProject,
} from "../services/project-service.js";

export function projectRoutes(pool: PgPool): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get("/", async (c) => c.json(await listProjects(pool, c.var.user)));

  router.post(
    "/",
    zValidator("json", createProjectSchema, zodHook),
    async (c) => c.json(await createProject(pool, c.var.user, c.req.valid("json").name), 201),
  );

  router.get("/:id", async (c) => c.json(await getProject(pool, c.var.user, c.req.param("id")!)));

  router.patch(
    "/:id",
    zValidator("json", updateProjectSchema, zodHook),
    async (c) =>
      c.json(await updateProject(pool, c.var.user, c.req.param("id")!, c.req.valid("json"))),
  );

  router.post(
    "/:id/members",
    zValidator("json", inviteProjectMemberSchema, zodHook),
    async (c) => {
      const input = c.req.valid("json");
      return c.json(
        await inviteMember(pool, c.var.user, c.req.param("id")!, input.email, input.role),
        201,
      );
    },
  );

  router.delete("/:id/members/:memberId", async (c) => {
    await removeMember(pool, c.var.user, c.req.param("id")!, c.req.param("memberId")!);
    return c.body(null, 204);
  });

  return router;
}