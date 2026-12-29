import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getPool, type PgPool } from "../../infra/db.js";
import { readServerConfig } from "../../infra/config.js";
import { loadLocalEnv } from "../../infra/env.js";
import * as schema from "../../db/schema.js";
import { projectMembers, projects } from "../access/schema.js";
import { user as userTable } from "./schema.js";

loadLocalEnv();

// One database, one pool: Better Auth and business queries share the same connection.
// Project isolation is enforced by the scoped application services, not by database roles.
const config = readServerConfig();

/** Public auth capabilities used by the login page. Secrets never leave the server. */
export const authMethods = {
  password: true,
  github: Boolean(config.github),
  registration: config.allowRegistration && process.env.PDCA_DESKTOP !== "1",
} as const;

const BOOTSTRAP_ADMIN_LOCK = 73_821_119;

/**
 * Runs after Better Auth commits a new user. Every new account gets its initial private project.
 * Platform administrator is granted only by the protected setup or desktop bootstrap flow.
 */
async function initializeNewUser(pool: PgPool, userId: string, email: string): Promise<void> {
  await pool.transaction(async (tx) => {
    const existingProject = (
      await tx
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.ownerId, userId))
        .limit(1)
    )[0];
    if (existingProject) return;

    const projectId = randomUUID();
    const now = new Date();
    await tx.insert(projects).values({
      id: projectId,
      name: "我的项目",
      ownerId: userId,
      visibility: "private",
      createdAt: now,
      updatedAt: now,
    });
    await tx
      .insert(projectMembers)
      .values({
        projectId,
        userId,
        email: email.toLowerCase(),
        role: "owner",
        createdAt: now,
      })
      .onConflictDoNothing();
  });
}

function buildAuth(pool: PgPool) {
  const db = pool.orm;
  return betterAuth({
    secret: config.authSecret,
    baseURL: config.authUrl,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    socialProviders: config.github
      ? {
          github: {
            clientId: config.github.clientId,
            clientSecret: config.github.clientSecret,
            disableSignUp: !config.allowRegistration,
          },
        }
      : undefined,
    user: {
      additionalFields: {
        role: { type: "string", required: false, input: false },
        locale: { type: "string", required: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (newUser) => {
            await initializeNewUser(pool, newUser.id, newUser.email);
          },
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 12,
      updateAge: 60 * 60,
    },
    // Email/password and GitHub accounts are intentionally not auto-linked by email.
    // Local email addresses are not verified yet; auto-linking would risk account takeover.
    account: {
      accountLinking: { enabled: false },
    },
    disabledPaths: ["/update-user"],
    rateLimit: {
      enabled: true,
      window: 60,
      max: 120,
      customRules: {
        "/sign-in/email": { window: 60, max: 20 },
        "/sign-up/email": { window: 60, max: 30 },
      },
    },
    advanced: {
      ipAddress: {
        // The HTTP layer normalizes this single header from the real socket and trusted proxies.
        ipAddressHeaders: ["x-forwarded-for"],
      },
    },
    trustedOrigins: config.trustedOrigins,
  });
}

type AuthInstance = ReturnType<typeof buildAuth>;
const authByPool = new WeakMap<PgPool, AuthInstance>();

/**
 * Better Auth captures its Drizzle database when constructed. Key the instance by pool so a
 * setup retry after a failed connection can never keep using a closed pool.
 */
export function getAuth(pool: PgPool = getPool()): AuthInstance {
  let instance = authByPool.get(pool);
  if (!instance) {
    instance = buildAuth(pool);
    authByPool.set(pool, instance);
  }
  return instance;
}

/** Grant the very first administrator. The caller must already be authorized by setup/desktop. */
export async function grantInitialAdmin(pool: PgPool, userId: string): Promise<boolean> {
  return pool.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${BOOTSTRAP_ADMIN_LOCK})`);
    const existing = (
      await tx
        .select({ id: userTable.id })
        .from(userTable)
        .where(eq(userTable.role, "admin"))
        .limit(1)
    )[0];
    if (existing) return false;
    await tx.update(userTable).set({ role: "admin" }).where(eq(userTable.id, userId));
    return true;
  });
}

/**
 * Create the first administrator from the protected setup flow.
 * The public HTTP route is not available while the setup handler is mounted.
 */
export async function createInitialAdmin(
  input: {
    email: string;
    password: string;
    name?: string;
  },
  pool: PgPool = getPool(),
): Promise<void> {
  const existing = (
    await pool.orm
      .select({ id: userTable.id })
      .from(userTable)
      .where(eq(userTable.role, "admin"))
      .limit(1)
  )[0];
  if (existing) throw new Error("平台管理员已经存在");
  const authInstance = getAuth(pool);
  const email = input.email.trim().toLowerCase();
  const password = input.password;
  const name = input.name?.trim() || "平台管理员";
  const response = await authInstance.handler(
    new Request(`${config.authUrl}/api/auth/sign-up/email`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: config.authUrl,
        "x-forwarded-for": "127.0.0.1",
      },
      body: JSON.stringify({
        name,
        email,
        password,
      }),
    }),
  );
  let userId: string | undefined;
  if (!response.ok) {
    // A previous protected attempt can commit the account and then fail while granting the
    // role. Retrying with the same credentials must be able to finish that bootstrap.
    const retry = await authInstance.handler(
      new Request(`${config.authUrl}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: config.authUrl,
          "x-forwarded-for": "127.0.0.1",
        },
        body: JSON.stringify({ email, password }),
      }),
    );
    const retryPayload = (await retry.json().catch(() => null)) as {
      user?: { id?: string };
    } | null;
    userId = retryPayload?.user?.id;
    if (!retry.ok || !userId) {
      const payload = (await response.json().catch(() => null)) as { message?: string } | null;
      throw new Error(
        payload?.message ||
          `创建管理员失败（HTTP ${response.status}）；如果该邮箱已被之前的安装尝试占用，请使用当时的密码重试或更换邮箱`,
      );
    }
  } else {
    const payload = (await response.json()) as { user?: { id?: string } };
    userId = payload.user?.id;
  }
  if (!userId) throw new Error("创建管理员后未返回用户 ID");
  await initializeNewUser(pool, userId, email);
  if (!(await grantInitialAdmin(pool, userId))) throw new Error("平台管理员已经存在");
}
