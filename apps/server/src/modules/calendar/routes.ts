import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../../infra/http.js";
import { parseId, runIn, zodHook } from "../../infra/http.js";
import { getCalendarEvents } from "./calendar-service.js";
import {
  listDueReminders,
  markAllRemindersRead,
  markReminderRead,
  snoozeReminder,
} from "./reminder-service.js";
import { calendarQuerySchema, reminderSnoozeSchema } from "./schemas.js";

export function calendarRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  router.get(
    "/",
    zValidator("query", calendarQuerySchema, zodHook),
    async (c) =>
      c.json(await runIn(c, (db, ctx) => getCalendarEvents(db, ctx, c.req.valid("query")))),
  );
  return router;
}

export function reminderRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get("/", async (c) =>
    c.json(await runIn(c, (db, ctx) => listDueReminders(db, ctx.projectId, ctx.userId))),
  );

  router.post("/read-all", async (c) => {
    await runIn(c, (db, ctx) => markAllRemindersRead(db, ctx.projectId, ctx.userId));
    return c.body(null, 204);
  });

  router.post("/:id/read", async (c) => {
    await runIn(c, (db, ctx) =>
      markReminderRead(db, ctx.projectId, ctx.userId, parseId(c.req.param("id"))),
    );
    return c.body(null, 204);
  });

  router.post(
    "/:id/snooze",
    zValidator("json", reminderSnoozeSchema, zodHook),
    async (c) =>
      c.json(
        await runIn(c, (db, ctx) =>
          snoozeReminder(
            db,
            ctx.projectId,
            ctx.userId,
            parseId(c.req.param("id")),
            c.req.valid("json").minutes,
          ),
        ),
      ),
  );

  return router;
}
