import { randomBytes } from "node:crypto";
import { and, eq, like } from "drizzle-orm";
import { loadLocalEnv } from "./lib/env.js";

loadLocalEnv();

const useTest = process.argv.includes("--test");
if (useTest) {
  const testUrl = process.env.APP_DATABASE_URL_TEST;
  if (!testUrl) throw new Error("APP_DATABASE_URL_TEST 未配置");
  const authTestUrl = process.env.AUTH_DATABASE_URL_TEST;
  if (!authTestUrl) throw new Error("AUTH_DATABASE_URL_TEST 未配置");
  process.env.APP_DATABASE_URL = testUrl;
  process.env.AUTH_DATABASE_URL = authTestUrl;
}
// bootstrap 是唯一允许临时打开注册的入口；进程结束即失效
process.env.ALLOW_BOOTSTRAP_SIGNUP = "1";

const { auth, ensurePersonalOrganization } = await import("./auth.js");
const { getAppPool, withTenant } = await import("./db/pg/client.js");
const { member, organization } = await import("./db/pg/auth-schema.js");

const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
if (!email) throw new Error("BOOTSTRAP_ADMIN_EMAIL 未配置");

const provided = process.env.BOOTSTRAP_ADMIN_PASSWORD?.trim();
const password = provided && provided.length > 0 ? provided : randomBytes(18).toString("base64url");
const generated = !provided;

const pool = getAppPool();

async function findUserId(target: string): Promise<string | undefined> {
  const rows = await pool.query('select id from auth."user" where email = $1', [target]);
  return (rows.rows[0]?.id as string | undefined) ?? undefined;
}

let userId = await findUserId(email);

if (userId) {
  console.log(`admin user ${email} already exists`);
} else {
  try {
    const result = await auth.api.signUpEmail({
      body: { email, password, name: "管理员" },
    });
    userId = result.user.id;
    console.log(`created admin user ${email}`);
  } catch {
    // 竞态下已存在：回读
    userId = await findUserId(email);
    if (!userId) throw new Error("bootstrap 创建管理员失败");
  }
}

// databaseHooks 已建个人租户；这里兜底一次，保证幂等
await ensurePersonalOrganization(userId);

await withTenant(pool, { tenantId: "", userId, isPlatformAdmin: true }, async (db) => {
  await db.execute(`update auth."user" set role = 'admin', email_verified = true where id = '${userId}'`);
  const rows = await db
    .select({ tenantId: organization.id })
    .from(member)
    .innerJoin(organization, eq(member.organizationId, organization.id))
    .where(and(eq(member.userId, userId), like(organization.slug, "personal-%")))
    .limit(1);
  if (!rows[0]) throw new Error("个人租户缺失");
});

if (generated) {
  console.log(`generated admin password (shown once): ${password}`);
}
console.log("bootstrap done");
