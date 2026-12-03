import { zValidator } from "@hono/zod-validator";
import type { Hono } from "hono";
import type { AppEnv } from "../lib/http.js";
import { parseId, runIn, zodHook } from "../lib/http.js";
import { createReviewSchema } from "../lib/validation.js";
import { submitReview } from "../services/review-service.js";

/** Check：检查，挂在 /api/items/:id/reviews */
export function registerReviewRoutes(router: Hono<AppEnv>): void {
  router.post(
    "/:id/reviews",
    zValidator("json", createReviewSchema, zodHook),
    async (c) =>
      c.json(
        await runIn(c, (db, ctx) =>
          submitReview(db, ctx.projectId, parseId(c.req.param("id")), c.req.valid("json")),
        ),
        201,
      ),
  );
}
