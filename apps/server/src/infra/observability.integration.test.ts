import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../test/database.js";
import { seedTestUser, testApp } from "../test/app.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDatabase;
const metricsToken = "metrics-test-token-0123456789abcdefghijklmnopqrstuvwxyz";

describe("health, readiness and metrics", () => {
  beforeAll(async () => {
    db = await createTestDatabase();
    process.env.PDCA_METRICS_TOKEN = metricsToken;
  });

  afterAll(async () => {
    delete process.env.PDCA_METRICS_TOKEN;
    await db.cleanup();
  });

  it("separates liveness from database readiness and protects metrics", async () => {
    const user = await seedTestUser(db.pool, `metrics-${Date.now()}@example.test`);
    const app = await testApp(db.pool, user);
    const live = await app.request("http://127.0.0.1:3000/api/livez");
    expect(live.status).toBe(200);
    expect(((await live.json()) as { status: string }).status).toBe("ok");
    const ready = await app.request("http://127.0.0.1:3000/api/readyz");
    expect(ready.status).toBe(200);
    expect(((await ready.json()) as { status: string }).status).toBe("ready");

    const denied = await app.request("http://127.0.0.1:3000/metrics");
    expect(denied.status).toBe(404);
    const unauthorized = await app.request("http://127.0.0.1:3000/metrics", {
      headers: { authorization: "Bearer wrong-token" },
    });
    expect(unauthorized.status).toBe(404);
    const metrics = await app.request("http://127.0.0.1:3000/metrics", {
      headers: { authorization: `Bearer ${metricsToken}` },
    });
    expect(metrics.status).toBe(200);
    expect(metrics.headers.get("content-type")).toContain("text/plain");
    const body = await metrics.text();
    expect(body).toContain("pdca_http_requests_total");
    expect(body).toContain("pdca_http_request_duration_seconds");
    expect(body).toContain("pdca_process_start_time_seconds");
  });

  it("returns a nonce-bound proof only for desktop health checks", async () => {
    const previous = {
      desktop: process.env.PDCA_DESKTOP,
      token: process.env.PDCA_DESKTOP_BOOTSTRAP_TOKEN,
      secret: process.env.BETTER_AUTH_SECRET,
      url: process.env.BETTER_AUTH_URL,
    };
    process.env.PDCA_DESKTOP = "1";
    process.env.PDCA_DESKTOP_BOOTSTRAP_TOKEN = "desktop-bootstrap-token";
    process.env.BETTER_AUTH_SECRET = "desktop-test-secret-0123456789abcdef";
    process.env.BETTER_AUTH_URL = "http://127.0.0.1:3000";
    try {
      const user = await seedTestUser(db.pool, `health-${Date.now()}@example.test`);
      const app = await testApp(db.pool, user);
      const response = await app.request(
        "http://127.0.0.1:3000/api/health?challenge=test-challenge",
      );
      expect(response.status).toBe(200);
      const payload = (await response.json()) as { proof?: string };
      expect(payload.proof).toMatch(/^[0-9a-f]{64}$/);
      const withoutChallenge = await app.request("http://127.0.0.1:3000/api/health");
      expect(((await withoutChallenge.json()) as { proof?: string }).proof).toBeUndefined();
    } finally {
      if (previous.desktop === undefined) delete process.env.PDCA_DESKTOP;
      else process.env.PDCA_DESKTOP = previous.desktop;
      if (previous.token === undefined) delete process.env.PDCA_DESKTOP_BOOTSTRAP_TOKEN;
      else process.env.PDCA_DESKTOP_BOOTSTRAP_TOKEN = previous.token;
      if (previous.secret === undefined) delete process.env.BETTER_AUTH_SECRET;
      else process.env.BETTER_AUTH_SECRET = previous.secret;
      if (previous.url === undefined) delete process.env.BETTER_AUTH_URL;
      else process.env.BETTER_AUTH_URL = previous.url;
    }
  });
});
