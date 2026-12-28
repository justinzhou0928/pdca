import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getPool } from "../../infra/db.js";
import { readServerConfig } from "../../infra/config.js";
import { loadLocalEnv } from "../../infra/env.js";
import * as schema from "../../db/schema.js";
import { projectMembers, projects } from "../access/schema.js";
import { user as userTable } from "./schema.js";

loadLocalEnv();

// One database, one pool: Better Auth and business queries share the same connection.
// Project isolation is enforced by the scoped application services, not by database roles.
const pool = getPool();
const db = pool.orm;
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
async function initializeNewUser(userId: string, email: string): Promise<void> {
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

export const auth = betterAuth({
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
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (newUser) => {
          await initializeNewUser(newUser.id, newUser.email);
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

/** Grant the very first administrator. The caller must already be authorized by setup/desktop. */
export async function grantInitialAdmin(userId: string): Promise<boolean> {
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
export async function createInitialAdmin(input: {
  email: string;
  password: string;
  name?: string;
}): Promise<void> {
  const existing = (
    await pool.orm
      .select({ id: userTable.id })
      .from(userTable)
      .where(eq(userTable.role, "admin"))
      .limit(1)
  )[0];
  if (existing) throw new Error("平台管理员已经存在");
  const response = await auth.handler(
    new Request(`${config.authUrl}/api/auth/sign-up/email`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: config.authUrl,
        "x-forwarded-for": "127.0.0.1",
      },
      body: JSON.stringify({
        name: input.name?.trim() || "平台管理员",
        email: input.email.trim().toLowerCase(),
        password: input.password,
      }),
    }),
  );
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(payload?.message || `创建管理员失败（HTTP ${response.status}）`);
  }
  const payload = (await response.json()) as { user?: { id?: string } };
  const userId = payload.user?.id;
  if (!userId) throw new Error("创建管理员后未返回用户 ID");
  if (!(await grantInitialAdmin(userId))) throw new Error("平台管理员已经存在");
}
