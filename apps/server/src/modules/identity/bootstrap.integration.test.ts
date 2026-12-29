import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../../test/database.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
type AuthModule = typeof import("./auth.js");

let db: TestDatabase;
let identity: AuthModule;

async function userRole(email: string): Promise<string | null> {
  const result = await db.pool.exclusive(() =>
    db.pool.query<{ role: string | null }>('select role from auth."user" where email = $1', [
      email,
    ]),
  );
  return result.rows[0]?.role ?? null;
}

async function projectCount(userId: string): Promise<number> {
  const result = await db.pool.exclusive(() =>
    db.pool.query<{ count: string }>(
      "select count(*)::text as count from app.projects where owner_id = $1",
      [userId],
    ),
  );
  return Number(result.rows[0]?.count ?? 0);
}

describe("identity bootstrap", () => {
  beforeAll(async () => {
    db = await createTestDatabase();
    identity = await import("./auth.js");
  });

  afterAll(async () => {
    await db.cleanup();
  });

  it("grants admin only through the explicit bootstrap operation and creates the first project", async () => {
    await db.reset();
    await identity.createInitialAdmin({
      email: "Root@Example.test",
      password: "bootstrap-password-123",
    });
    expect(await userRole("root@example.test")).toBe("admin");
    const row = await db.pool.exclusive(() =>
      db.pool.query<{ id: string }>('select id from auth."user" where email = $1', [
        "root@example.test",
      ]),
    );
    expect(await projectCount(row.rows[0]!.id)).toBe(1);
    await expect(
      identity.createInitialAdmin({
        email: "second@example.test",
        password: "bootstrap-password-456",
      }),
    ).rejects.toThrow(/管理员已经存在/);
  });

  it("does not promote ordinary sign-ups to platform admin", async () => {
    await db.reset();
    await identity.createInitialAdmin({
      email: "root@example.test",
      password: "bootstrap-password-123",
    });
    const response = await identity.getAuth(db.pool).handler(
      new Request("http://127.0.0.1:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://127.0.0.1:3000" },
        body: JSON.stringify({
          name: "普通用户",
          email: "member@example.test",
          password: "member-password-123",
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(await userRole("member@example.test")).toBeNull();
    const row = await db.pool.exclusive(() =>
      db.pool.query<{ id: string }>('select id from auth."user" where email = $1', [
        "member@example.test",
      ]),
    );
    expect(await projectCount(row.rows[0]!.id)).toBe(1);
  });

  it("finishes a bootstrap retry after a user was created without admin", async () => {
    await db.reset();
    const signUp = await identity.getAuth(db.pool).handler(
      new Request("http://127.0.0.1:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://127.0.0.1:3000" },
        body: JSON.stringify({
          name: "半完成管理员",
          email: "retry@example.test",
          password: "bootstrap-password-123",
        }),
      }),
    );
    expect(signUp.status).toBe(200);
    expect(await userRole("retry@example.test")).toBeNull();

    await identity.createInitialAdmin({
      email: "retry@example.test",
      password: "bootstrap-password-123",
    });
    expect(await userRole("retry@example.test")).toBe("admin");
    const row = await db.pool.exclusive(() =>
      db.pool.query<{ id: string; count: string }>(
        `select u.id, (select count(*)::text from app.projects p where p.owner_id = u.id) as count
           from auth."user" u where u.email = $1`,
        ["retry@example.test"],
      ),
    );
    expect(row.rows[0]?.count).toBe("1");
  });
});
