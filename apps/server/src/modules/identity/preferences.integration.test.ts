import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import type { SessionUser } from "../../infra/http.js";
import { createTestDatabase } from "../../test/database.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;

describe("account locale preferences", () => {
  let db: TestDatabase;
  let session: SessionUser | null;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    db = await createTestDatabase();
    app = createApp({ pool: db.pool, getSessionUser: async () => session });
  });

  afterAll(async () => {
    await db.cleanup();
  });

  beforeEach(async () => {
    await db.reset();
    session = { id: "locale-user", email: "locale@example.test", name: "Locale User", role: null };
    await db.pool.exclusive(() =>
      db.pool.query(
        'insert into auth."user" (id, name, email, email_verified, created_at, updated_at) values ($1, $2, $3, true, now(), now())',
        ["locale-user", "Locale User", "locale@example.test"],
      ),
    );
  });

  it("persists a supported interface language on the signed-in account", async () => {
    const response = await app.request("http://127.0.0.1:3000/api/me/preferences", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: "http://127.0.0.1:3000",
        "sec-fetch-site": "same-origin",
      },
      body: JSON.stringify({ locale: "en" }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ locale: "en" });
    const row = await db.pool.exclusive(() =>
      db.pool.query<{ locale: string }>('select locale from auth."user" where id = $1', [
        "locale-user",
      ]),
    );
    expect(row.rows[0]?.locale).toBe("en");
  });

  it("rejects unsupported locales and anonymous updates", async () => {
    const invalid = await app.request("http://127.0.0.1:3000/api/me/preferences", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: "http://127.0.0.1:3000",
        "sec-fetch-site": "same-origin",
      },
      body: JSON.stringify({ locale: "fr" }),
    });
    expect(invalid.status).toBe(400);

    session = null;
    const anonymous = await app.request("http://127.0.0.1:3000/api/me/preferences", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: "http://127.0.0.1:3000",
        "sec-fetch-site": "same-origin",
      },
      body: JSON.stringify({ locale: "zh-CN" }),
    });
    expect(anonymous.status).toBe(401);
  });
});
