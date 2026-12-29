import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { SUPPORTED_LOCALES } from "@pdca/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { PgPool } from "../../infra/db.js";
import type { AppEnv } from "../../infra/http.js";
import { zodHook } from "../../infra/http.js";
import { notFound } from "../../infra/errors.js";
import { user } from "./schema.js";

const preferencesSchema = z.object({ locale: z.enum(SUPPORTED_LOCALES) });

/** Per-account settings that are not project-scoped. Better Auth owns the user row. */
export function identityRoutes(pool: PgPool): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.patch("/me/preferences", zValidator("json", preferencesSchema, zodHook), async (c) => {
    const { locale } = c.req.valid("json");
    const updated = await pool.orm
      .update(user)
      .set({ locale, updatedAt: new Date() })
      .where(eq(user.id, c.var.user.id))
      .returning({ locale: user.locale });
    if (!updated[0]) throw notFound("User not found");
    c.var.user.locale = locale;
    return c.json({ locale: updated[0].locale });
  });

  return router;
}
