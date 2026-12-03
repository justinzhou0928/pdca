import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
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

/** Casdoor OIDC：配置齐全才启用；未配置时保留本地登录，避免开发环境锁死。 */
const casdoorUrl = process.env.CASDOOR_URL?.trim().replace(/\/+$/, "");
const casdoorClientId = process.env.CASDOOR_CLIENT_ID?.trim();
const casdoorClientSecret = process.env.CASDOOR_CLIENT_SECRET?.trim();
export const casdoorEnabled = Boolean(casdoorUrl && casdoorClientId && casdoorClientSecret);
export const localLoginEnabled = process.env.AUTH_LOCAL_LOGIN !== "0";
const casdoorAdminRole = process.env.CASDOOR_ADMIN_ROLE?.trim() || "pdca_admin";

/** Casdoor 的 roles 可能是字符串数组或角色对象数组，统一成角色名。 */
function normalizeRoleNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object" && "name" in item) {
        return String((item as { name?: unknown }).name ?? "");
      }
      return "";
    })
    .map((name) => name.trim())
    .filter(Boolean);
}

/** 一个用户可以同时是普通用户和管理员；只要命中管理员角色就取 admin。 */
function resolveCasdoorRole(profile: Record<string, unknown>): "admin" | "user" {
  const roles = normalizeRoleNames(profile.roles ?? profile.Roles);
  return roles.includes(casdoorAdminRole) ? "admin" : "user";
}

const casdoorPlugin = casdoorEnabled
  ? genericOAuth({
      config: [
        {
          providerId: "casdoor",
          name: "Casdoor",
          discoveryUrl: `${casdoorUrl}/.well-known/openid-configuration`,
          clientId: casdoorClientId!,
          clientSecret: casdoorClientSecret!,
          scopes: ["openid", "profile", "email"],
          pkce: true,
          requireIdTokenVerification: true,
          mapProfileToUser: (profile) => {
            const role = resolveCasdoorRole(profile as Record<string, unknown>);
            return { role };
          },
        },
      ],
    })
  : null;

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

// 信任来源：BETTER_AUTH_URL 自身 + 本地开发地址。
// 127.0.0.1 与 localhost 是同一台机器的两种写法，都要信任，
// 否则浏览器用 localhost 打开时登录 POST 会被 403 INVALID_ORIGIN 拒绝。
// 多地址部署（IP / 域名并用）用 EXTRA_TRUSTED_ORIGINS（逗号分隔）扩展，不必改代码。
const extraTrustedOrigins = (process.env.EXTRA_TRUSTED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),
  // 角色由 Casdoor 的 roles claim 映射而来，不允许前端直接提交。
  user: {
    additionalFields: {
      role: { type: "string", required: false, input: true },
    },
    // 老用户再次登录时，用 Casdoor 的最新 roles 覆盖本地角色，撤权可在下次登录生效。
    validateUserInfo: async ({ user, source }) => {
      if (source.oauth?.providerId !== "casdoor" || !user.id) return;
      const role = resolveCasdoorRole(source.oauth.profile ?? {});
      await db
        .update(authSchema.user)
        .set({ role })
        .where(eq(authSchema.user.id, user.id));
    },
  },
  emailAndPassword: {
    enabled: localLoginEnabled,
    // 仅 bootstrap 脚本会临时打开；正常运行关闭自助注册
    disableSignUp: process.env.ALLOW_BOOTSTRAP_SIGNUP !== "1",
  },
  databaseHooks: {
    user: {
      create: {
        // 任何新建用户（bootstrap 或 Casdoor 首次登录）都自动获得个人租户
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
  // 会话策略：闲置超时（OWASP idle timeout 的常规做法）。
  // 连续 12 小时不操作即失效，需要重新登录；活跃期间最多每小时续期一次，
  // 持续使用不被打断。默认值是 7 天 + 滑动续期，对每天使用的账号等于永不过期，故显式收紧。
  session: {
    expiresIn: 60 * 60 * 12,
    updateAge: 60 * 60,
  },
  // 纯个人空间：不启用组织/邀请插件，避免暴露团队相关接口。
  // organization / member 表仍作为租户边界由领域代码直接读写。
  plugins: [...(casdoorPlugin ? [casdoorPlugin] : [])],
  // 角色只允许 OAuth 回调写入，禁止用户通过 update-user 自行提权。
  disabledPaths: ["/update-user"],
  // Casdoor 首次登录按已验证邮箱与既有账号合并，避免迁移后出现重复账号。
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ["casdoor"],
    },
  },
  // 生产环境限流按客户端 IP 计桶。Node 只监听 127.0.0.1，前面是同机 nginx，
  // 因此信任回环代理：从 XFF 链右侧跳过 127.0.0.1 取真实客户端 IP，
  // 多跳代理（公司网关）场景也能解析；不配这项时多值 XFF 会被判不可信，
  // 限流退化为全站共享桶（登录 3 次/10 秒所有人共用）。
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
