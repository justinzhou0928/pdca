import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, like } from "drizzle-orm";
import { getAppPool, getAuthPool, withTenant } from "./db/pg/client.js";
import * as domainSchema from "./db/pg/schema.js";
import { member, organization } from "./db/pg/auth-schema.js";
import * as authSchema from "./db/pg/auth-schema.js";
import { loadLocalEnv } from "./lib/env.js";

// 必须在读 env 前加载（ESM import 提升，这里靠模块自身顺序执行保证）
loadLocalEnv();

// Better Auth 需要读写 auth / tenancy 两张边界表，走独立的 pdca_auth 连接；
// 业务查询仍留在 pdca_app，两个职责不混用。
const authPool = getAuthPool();
const appPool = getAppPool();
const schema = { ...domainSchema, ...authSchema };
const db = drizzle(authPool, { schema });

/** 给新用户建个人空间（Better Auth organization）+ owner 成员关系。 */
export async function ensurePersonalOrganization(userId: string): Promise<string> {
  return withTenant(appPool, { tenantId: "", userId, isPlatformAdmin: true }, async (tx) => {
    const existing = await tx
      .select({ tenantId: organization.id })
      .from(member)
      .innerJoin(organization, eq(member.organizationId, organization.id))
      .where(and(eq(member.userId, userId), like(organization.slug, "personal-%")))
      .limit(1);

    if (existing[0]) return existing[0].tenantId;

    const tenantId = randomUUID();
    const now = new Date();
    await tx.insert(organization).values({
      id: tenantId,
      name: "个人空间",
      slug: `personal-${tenantId}`,
      createdAt: now,
      metadata: '{"type":"personal"}',
    });
    await tx.insert(member).values({
      id: randomUUID(),
      organizationId: tenantId,
      userId,
      role: "owner",
      createdAt: now,
    });
    return tenantId;
  });
}

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    // 仅 bootstrap 脚本会临时打开；正常运行关闭自助注册
    disableSignUp: process.env.ALLOW_BOOTSTRAP_SIGNUP !== "1",
  },
  databaseHooks: {
    user: {
      create: {
        // 任何新建用户（bootstrap、管理员建号）都自动获得个人租户
        after: async (user) => {
          try {
            await ensurePersonalOrganization(user.id);
          } catch (error) {
            console.error("[auth] 创建个人租户失败", error);
            throw error;
          }
        },
      },
    },
  },
  // 纯个人空间：不启用组织/邀请插件，避免暴露团队相关接口。
  // organization / member 表仍作为租户边界由领域代码直接读写。
  plugins: [admin()],
  trustedOrigins: ["http://127.0.0.1:5173", "http://127.0.0.1:3000"],
});
