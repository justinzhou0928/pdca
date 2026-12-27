import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getPool } from "../../infra/db.js";
import { loadLocalEnv } from "../../infra/env.js";
import * as schema from "../../db/schema.js";

loadLocalEnv();

// One database, one pool: Better Auth and business queries share the same connection.
// Project isolation is enforced by the scoped application services, not by database roles.
const pool = getPool();
const db = pool.orm;

const githubClientId = process.env.GITHUB_CLIENT_ID?.trim();
const githubClientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
const githubEnabled = Boolean(githubClientId && githubClientSecret);

/** Public auth capabilities used by the login page. Secrets never leave the server. */
export const authMethods = {
  password: true,
  github: githubEnabled,
} as const;

const BOOTSTRAP_ADMIN_LOCK = 73_821_119;

/**
 * Runs after Better Auth commits a new user. In one transaction:
 * - the first local user becomes platform admin (single transaction-scoped advisory lock);
 * - every user gets their initial private project.
 */
async function initializeNewUser(userId: string, email: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock($1)", [BOOTSTRAP_ADMIN_LOCK]);
    const existingAdmin = await client.query<{ one: number }>(
      'select 1 as one from auth."user" where role = $1 limit 1',
      ["admin"],
    );
    if (!existingAdmin.rows[0]) {
      await client.query('update auth."user" set role = $1 where id = $2', ["admin", userId]);
    } else {
      await client.query('update auth."user" set role = coalesce(role, $1) where id = $2', ["user", userId]);
    }

    const existingProject = await client.query<{ id: string }>(
      "select id from app.projects where owner_id = $1 limit 1",
      [userId],
    );
    if (!existingProject.rows[0]) {
      const projectId = randomUUID();
      const now = new Date();
      await client.query(
        `insert into app.projects (id, name, owner_id, visibility, created_at, updated_at)
         values ($1, $2, $3, 'private', $4, $4)`,
        [projectId, "我的项目", userId, now],
      );
      await client.query(
        `insert into app.project_members (project_id, user_id, email, role, created_at)
         values ($1, $2, lower($3), 'owner', $4)
         on conflict (project_id, email) do nothing`,
        [projectId, userId, email, now],
      );
    }
    await client.query("commit");
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      // Keep the original error.
    }
    throw error;
  } finally {
    client.release();
  }
}

const extraTrustedOrigins = (process.env.EXTRA_TRUSTED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Local development works without a config file. Production must set BETTER_AUTH_SECRET.
const authSecret =
  process.env.BETTER_AUTH_SECRET?.trim() ||
  (process.env.NODE_ENV === "production"
    ? undefined
    : "pdca-local-dev-secret-0123456789abcdef");

export const auth = betterAuth({
  ...(authSecret ? { secret: authSecret } : {}),
  baseURL: process.env.BETTER_AUTH_URL ?? "http://127.0.0.1:3000",
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    autoSignIn: true,
  },
  socialProviders: githubEnabled
    ? {
        github: {
          clientId: githubClientId!,
          clientSecret: githubClientSecret!,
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
  advanced: {
    ipAddress: {
      ipAddressHeaders: ["x-forwarded-for", "x-real-ip"],
      trustedProxies: ["127.0.0.1/32", "::1/128"],
    },
  },
  trustedOrigins: [
    process.env.BETTER_AUTH_URL ?? "http://127.0.0.1:3000",
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    "http://127.0.0.1:3000",
    "http://localhost:3000",
    ...extraTrustedOrigins,
  ],
});
