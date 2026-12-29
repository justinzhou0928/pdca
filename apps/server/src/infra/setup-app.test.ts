import { describe, expect, it } from "vitest";
import { createSetupApp, type SetupCompletion } from "./setup-app.js";

const token = "setup-test-token-0123456789abcdef";
const admin = { email: "admin@example.test", password: "admin-password-123" };

function headers(extra: Record<string, string> = {}): Record<string, string> {
  return { "content-type": "application/json", "x-setup-token": token, ...extra };
}

describe("setup application security", () => {
  it("keeps liveness available and readiness closed before setup completes", async () => {
    const app = createSetupApp({
      webDir: null,
      stage: "database",
      setupToken: token,
      onComplete: async () => {},
    });
    const live = await app.request("/api/livez");
    expect(live.status).toBe(200);
    expect(((await live.json()) as { status: string }).status).toBe("ok");
    const ready = await app.request("/api/readyz");
    expect(ready.status).toBe(503);
    expect(((await ready.json()) as { status: string }).status).toBe("not_ready");
    const health = await app.request("/api/health");
    expect(health.status).toBe(200);
    expect(((await health.json()) as { setupRequired: boolean }).setupRequired).toBe(true);
  });

  it("requires the startup token for status-changing setup endpoints", async () => {
    let calls = 0;
    const app = createSetupApp({
      webDir: null,
      stage: "database",
      setupToken: token,
      onComplete: async () => {
        calls += 1;
      },
    });
    const unauthenticated = await app.request("/api/setup/apply", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ database: { type: "pglite" }, admin }),
    });
    expect(unauthenticated.status).toBe(401);
    const wrong = await app.request("/api/setup/test", {
      method: "POST",
      headers: headers({ "x-setup-token": "wrong" }),
      body: JSON.stringify({ type: "pglite" }),
    });
    expect(wrong.status).toBe(401);
    expect(calls).toBe(0);
  });

  it("accepts only the current stage payload and rejects oversized bodies", async () => {
    let calls = 0;
    const databaseApp = createSetupApp({
      webDir: null,
      stage: "database",
      setupToken: token,
      onComplete: async () => {
        calls += 1;
      },
    });
    const adminOnly = await databaseApp.request("/api/setup/apply", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ admin }),
    });
    expect(adminOnly.status).toBe(400);
    const oversized = await databaseApp.request("/api/setup/apply", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ database: { type: "pglite" }, admin, padding: "x".repeat(40_000) }),
    });
    expect(oversized.status).toBe(413);
    expect(calls).toBe(0);

    const adminApp = createSetupApp({
      webDir: null,
      stage: "admin",
      setupToken: token,
      onComplete: async () => {
        calls += 1;
      },
    });
    const accepted = await adminApp.request("/api/setup/apply", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ admin }),
    });
    expect(accepted.status).toBe(200);
    expect(calls).toBe(1);
  });

  it("serializes concurrent apply requests and releases the mutex after a failure", async () => {
    let calls = 0;
    let releaseFirst: (() => void) | undefined;
    const firstEntered = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let enteredResolve: (() => void) | undefined;
    const entered = new Promise<void>((resolve) => {
      enteredResolve = resolve;
    });
    let shouldFail = true;
    const app = createSetupApp({
      webDir: null,
      stage: "admin",
      setupToken: token,
      onComplete: async (completion: SetupCompletion) => {
        calls += 1;
        expect(completion.admin.email).toBe(admin.email);
        enteredResolve?.();
        if (shouldFail) {
          await firstEntered;
          throw new Error("simulated failure");
        }
      },
    });
    const request = () =>
      app.request("/api/setup/apply", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ admin }),
      });
    const first = request();
    await entered;
    const second = await request();
    expect(second.status).toBe(409);
    releaseFirst?.();
    expect((await first).status).toBe(500);

    shouldFail = false;
    expect((await request()).status).toBe(200);
    expect(calls).toBe(2);
  });

  it("reports the current stage and locks down the rest of the API surface", async () => {
    const app = createSetupApp({
      webDir: null,
      stage: "admin",
      setupToken: token,
      onComplete: async () => undefined,
    });
    const status = await app.request("http://127.0.0.1:3000/api/setup/status");
    expect(status.status).toBe(200);
    expect(await status.json()).toEqual({
      setupRequired: true,
      desktop: false,
      setupStage: "admin",
      defaultLocale: "en",
    });
    const testConnection = await app.request("/api/setup/test", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ type: "pglite" }),
    });
    expect(testConnection.status).toBe(409);
    const blocked = await app.request("http://127.0.0.1:3000/api/projects");
    expect(blocked.status).toBe(503);
    expect(await app.request("http://127.0.0.1:3000/")).toHaveProperty("status", 200);
  });

  it("validates database selections and allows a token-protected PGlite test", async () => {
    const app = createSetupApp({
      webDir: null,
      stage: "database",
      setupToken: token,
      onComplete: async () => undefined,
    });
    const invalid = await app.request("/api/setup/apply", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ database: { type: "postgresql", url: "mysql://bad" }, admin }),
    });
    expect(invalid.status).toBe(400);
    const pglite = await app.request("/api/setup/test", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ type: "pglite" }),
    });
    expect(pglite.status).toBe(200);
    expect(((await pglite.json()) as { ok: boolean }).ok).toBe(true);
  });
});
