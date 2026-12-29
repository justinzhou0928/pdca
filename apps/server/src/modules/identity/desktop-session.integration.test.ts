import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase } from "../../test/database.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDatabase;
let app: Awaited<ReturnType<typeof import("../../app.js").createApp>>;
const bootstrapToken = "desktop-integration-bootstrap-token";

beforeAll(async () => {
  process.env.PDCA_DESKTOP = "1";
  process.env.PDCA_DESKTOP_BOOTSTRAP_TOKEN = bootstrapToken;
  process.env.PDCA_DESKTOP_EMAIL = "desktop-admin@pdca.local";
  process.env.BETTER_AUTH_SECRET = "desktop-integration-secret-0123456789abcdef";
  db = await createTestDatabase();
  const { createApp } = await import("../../app.js");
  app = createApp({ pool: db.pool });
});

afterAll(async () => {
  delete process.env.PDCA_DESKTOP;
  delete process.env.PDCA_DESKTOP_BOOTSTRAP_TOKEN;
  delete process.env.PDCA_DESKTOP_EMAIL;
  delete process.env.BETTER_AUTH_SECRET;
  await db.cleanup();
});

describe("desktop bootstrap HTTP flow", () => {
  it("reports local data and log directories to the desktop shell", async () => {
    const response = await app.request(
      new Request("http://127.0.0.1:3000/api/setup/status", {
        headers: { Accept: "application/json" },
      }),
    );
    expect(response.status).toBe(200);
    const dataDir = path.dirname(path.resolve(process.env.PDCA_DATA_DIR ?? ""));
    await expect(response.json()).resolves.toMatchObject({
      desktop: true,
      dataDir,
      logDir: path.join(dataDir, "logs"),
    });
  });

  beforeEach(async () => {
    // External PostgreSQL keeps one database across test files, so a previous suite may
    // already have created an administrator. This flow must start with no admin.
    await db.reset();
  });

  it("creates one local admin through the protected POST exchange and blocks public sign-up", async () => {
    const publicSignup = await app.request(
      new Request("http://127.0.0.1:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "attacker",
          email: "attacker@example.test",
          password: "attacker-password-123",
        }),
      }),
    );
    expect(publicSignup.status).toBe(403);

    const wrong = await app.request(
      new Request("http://127.0.0.1:3000/api/desktop/session", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-desktop-bootstrap-token": "wrong-token",
        },
        body: "{}",
      }),
    );
    expect(wrong.status).toBe(404);

    const bootstrap = await app.request(
      new Request("http://127.0.0.1:3000/api/desktop/session", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-desktop-bootstrap-token": bootstrapToken,
        },
        body: "{}",
      }),
    );
    expect(bootstrap.status).toBe(200);
    expect(await bootstrap.json()).toEqual({ ok: true });
    const cookies = bootstrap.headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    const cookie = cookies.map((value) => value.split(";")[0]).join("; ");
    const session = await app.request(
      new Request("http://127.0.0.1:3000/api/auth/get-session", {
        headers: { cookie },
      }),
    );
    expect(session.status).toBe(200);
    expect(((await session.json()) as { user?: { email?: string } }).user?.email).toBe(
      "desktop-admin@pdca.local",
    );
    const row = await db.pool.exclusive(() =>
      db.pool.query<{ role: string }>('select role from auth."user" where email = $1', [
        "desktop-admin@pdca.local",
      ]),
    );
    expect(row.rows[0]?.role).toBe("admin");
  });
});
