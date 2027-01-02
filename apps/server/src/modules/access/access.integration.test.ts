import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase } from "../../test/database.js";
import type { SessionUser } from "../../infra/http.js";
import type { AppEnv } from "../../infra/http.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;

let db: TestDatabase;
let createApp: typeof import("../../app.js").createApp;

async function seedUser(email: string, role: string | null = null): Promise<SessionUser> {
  const id = randomUUID();
  const name = email.split("@")[0] ?? "user";
  await db.pool.exclusive(() =>
    db.pool.query(
      `insert into auth."user" (id, name, email, email_verified, role, created_at, updated_at)
       values ($1, $2, $3, false, $4, now(), now())`,
      [id, name, email, role],
    ),
  );
  return { id, email, name, role };
}

function appFor(user: SessionUser): Hono<AppEnv> {
  return createApp({
    pool: db.pool,
    getSessionUser: async (headers) => (headers.has("authorization") ? user : user),
  });
}

function jsonRequest(
  path: string,
  method: string,
  body: unknown,
  extra: Record<string, string> = {},
) {
  return new Request(`http://127.0.0.1:3000${path}`, {
    method,
    headers: { "content-type": "application/json", ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("access HTTP flows", () => {
  beforeAll(async () => {
    db = await createTestDatabase();
    ({ createApp } = await import("../../app.js"));
  });

  afterAll(async () => {
    await db.cleanup();
  });

  beforeEach(async () => {
    await db.reset();
  });

  it("creates a project, consumes an invite once, and enforces server-side viewer authorization", async () => {
    const owner = await seedUser("owner@example.test");
    const viewer = await seedUser("viewer@example.test");
    const ownerApp = appFor(owner);
    const viewerApp = appFor(viewer);
    const created = await ownerApp.request(
      jsonRequest("/api/projects", "POST", { name: "整改项目" }),
    );
    expect(created.status).toBe(201);
    const project = (await created.json()) as { id: string };

    const invited = await ownerApp.request(
      jsonRequest(`/api/projects/${project.id}/members`, "POST", {
        email: viewer.email,
        role: "viewer",
      }),
    );
    expect(invited.status).toBe(201);
    const invite = (await invited.json()) as { inviteToken: string };

    const accepted = await viewerApp.request(
      jsonRequest("/api/invites/accept", "POST", { token: invite.inviteToken }),
    );
    expect(accepted.status).toBe(200);
    const replay = await viewerApp.request(
      jsonRequest("/api/invites/accept", "POST", { token: invite.inviteToken }),
    );
    expect(replay.status).toBe(404);

    const projects = await viewerApp.request(new Request("http://127.0.0.1:3000/api/projects"));
    expect(projects.status).toBe(200);
    const list = (await projects.json()) as Array<{ id: string; role: string }>;
    expect(list).toContainEqual(expect.objectContaining({ id: project.id, role: "viewer" }));

    const patch = await viewerApp.request(
      jsonRequest(`/api/projects/${project.id}`, "PATCH", { name: "越权修改" }),
    );
    expect(patch.status).toBe(403);
  });

  it("keeps public sign-up closed but lets an invited email register", async () => {
    const owner = await seedUser("owner@example.test");
    const ownerApp = appFor(owner);
    const created = await ownerApp.request(
      jsonRequest("/api/projects", "POST", { name: "邀请注册" }),
    );
    const project = (await created.json()) as { id: string };
    const invited = await ownerApp.request(
      jsonRequest(`/api/projects/${project.id}/members`, "POST", {
        email: "newbie@example.test",
        role: "editor",
      }),
    );
    expect(invited.status).toBe(201);

    process.env.PDCA_ALLOW_REGISTRATION = "false";
    try {
      const guest = createApp({ pool: db.pool, getSessionUser: async () => null });
      const signUp = (email: string, name: string) =>
        guest.request(
          jsonRequest(
            "/api/auth/sign-up/email",
            "POST",
            { name, email, password: `${name}-password-123` },
            { origin: "http://127.0.0.1:3000" },
          ),
        );

      const stranger = await signUp("stranger@example.test", "stranger");
      expect(stranger.status).toBe(403);
      expect(((await stranger.json()) as { error: { code: string } }).error.code).toBe(
        "SIGN_UP_DISABLED",
      );

      const invitedSignUp = await signUp("newbie@example.test", "newbie");
      expect(invitedSignUp.status).toBe(200);
    } finally {
      delete process.env.PDCA_ALLOW_REGISTRATION;
    }
  });

  it("rejects cross-site form writes and oversized request bodies", async () => {
    const owner = await seedUser("owner@example.test");
    const app = appFor(owner);
    const csrf = await app.request(
      new Request("http://127.0.0.1:3000/api/projects", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: "https://evil.example",
          "sec-fetch-site": "cross-site",
        },
        body: "name=csrf",
      }),
    );
    expect(csrf.status).toBe(403);

    const oversized = await app.request(
      new Request("http://127.0.0.1:3000/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "x".repeat(1024 * 1024 + 64) }),
      }),
    );
    expect(oversized.status).toBe(413);
  });
});
