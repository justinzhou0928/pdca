import { randomBytes } from "node:crypto";
import { isIP } from "node:net";

const DEV_SECRET = "pdca-local-dev-secret-0123456789abcdef";
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export interface ServerConfig {
  insecureDev: boolean;
  authSecret: string;
  authUrl: string;
  trustedOrigins: string[];
  github: { clientId: string; clientSecret: string } | null;
  timezone: string;
  host: string;
  port: number;
  trustedProxyCidrs: string[];
  metricsToken: string | null;
  allowRegistration: boolean;
  defaultLocale: "zh-CN" | "en";
}

function fail(message: string): never {
  throw new Error(`[config] ${message}`);
}

/** Rough entropy estimate for rejecting template values and repeated strings. */
export function estimateSecretEntropy(secret: string): number {
  const counts = new Map<string, number>();
  for (const character of secret) counts.set(character, (counts.get(character) ?? 0) + 1);
  let bitsPerCharacter = 0;
  for (const count of counts.values()) {
    const probability = count / secret.length;
    bitsPerCharacter -= probability * Math.log2(probability);
  }
  return bitsPerCharacter * secret.length;
}

export function assertStrongSecret(secret: string, label = "密钥"): void {
  if (Buffer.byteLength(secret, "utf8") < 32) {
    fail(`${label}至少需要 32 字节；请使用 openssl rand -hex 32 生成`);
  }
  const normalized = secret.trim().toLowerCase();
  if (
    /placeholder|replace[-_ ]?with|change[-_ ]?me|changeme|example|sample|development|dev[-_ ]?secret/.test(
      normalized,
    ) ||
    estimateSecretEntropy(secret) < 128
  ) {
    fail(`${label}看起来是模板或低熵字符串；请使用密码学随机值`);
  }
}

function parseOrigin(value: string, label: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    fail(`${label}不是合法 URL：${value}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    fail(`${label}只支持 http/https：${value}`);
  }
  return url.origin;
}

function validateAuthUrl(value: string, insecureDev: boolean): string {
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    fail(`BETTER_AUTH_URL 只支持 http/https：${value}`);
  }
  const local = LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
  if (url.protocol !== "https:" && !local && !insecureDev) {
    fail("非本机地址必须使用 HTTPS；请设置正确的 BETTER_AUTH_URL 或反向代理");
  }
  return url.toString().replace(/\/$/, "");
}

function splitList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function assertCidr(value: string): void {
  const [address, rawPrefix, ...rest] = value.split("/");
  if (rest.length > 0 || !address || isIP(address) === 0) {
    fail(`PDCA_TRUSTED_PROXIES 包含无效地址：${value}`);
  }
  if (rawPrefix !== undefined) {
    const prefix = Number(rawPrefix);
    const max = isIP(address) === 4 ? 32 : 128;
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > max) {
      fail(`PDCA_TRUSTED_PROXIES 包含无效 CIDR：${value}`);
    }
  }
}

export function readServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const insecureDev = env.PDCA_INSECURE_DEV === "1";
  const configuredSecret = env.BETTER_AUTH_SECRET?.trim();
  if (configuredSecret) {
    assertStrongSecret(configuredSecret, "BETTER_AUTH_SECRET");
  } else if (!insecureDev) {
    fail("必须设置高熵 BETTER_AUTH_SECRET；本地开发需显式设置 PDCA_INSECURE_DEV=1");
  }
  const authSecret = configuredSecret || DEV_SECRET;

  const rawUrl = env.BETTER_AUTH_URL?.trim() || "http://127.0.0.1:3000";
  const authUrl = validateAuthUrl(rawUrl, insecureDev);
  const authOrigin = new URL(authUrl).origin;

  const trustedOrigins = new Set<string>([authOrigin]);
  if (insecureDev) {
    trustedOrigins.add("http://127.0.0.1:3000");
    trustedOrigins.add("http://localhost:3000");
    trustedOrigins.add("http://127.0.0.1:5173");
    trustedOrigins.add("http://localhost:5173");
  }
  // The Tauri shell discovers its loopback port only after Node listens. Trust the same
  // loopback host on any port so browser-origin checks work without predicting that port.
  if (env.PDCA_DESKTOP === "1") trustedOrigins.add("http://127.0.0.1:*");
  for (const value of splitList(env.EXTRA_TRUSTED_ORIGINS)) {
    trustedOrigins.add(parseOrigin(value, "EXTRA_TRUSTED_ORIGINS"));
  }

  const githubClientId = env.GITHUB_CLIENT_ID?.trim();
  const githubClientSecret = env.GITHUB_CLIENT_SECRET?.trim();
  if (Boolean(githubClientId) !== Boolean(githubClientSecret)) {
    fail("GITHUB_CLIENT_ID 与 GITHUB_CLIENT_SECRET 必须同时配置");
  }

  const timezone = env.PDCA_TIMEZONE?.trim() || env.TZ?.trim() || "Asia/Shanghai";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date());
  } catch {
    fail(`PDCA_TIMEZONE/TZ 不是有效 IANA 时区：${timezone}`);
  }

  const rawPort = env.PORT?.trim() || "3000";
  if (!/^\d+$/.test(rawPort)) fail(`PORT 必须是整数：${rawPort}`);
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) fail(`PORT 超出范围：${rawPort}`);

  const host = env.HOST?.trim() || "127.0.0.1";
  const trustedProxyCidrs = splitList(env.PDCA_TRUSTED_PROXIES ?? "127.0.0.1/32,::1/128");
  for (const cidr of trustedProxyCidrs) assertCidr(cidr);
  const metricsToken = env.PDCA_METRICS_TOKEN?.trim() || null;
  if (metricsToken) assertStrongSecret(metricsToken, "PDCA_METRICS_TOKEN");

  const rawRegistration = env.PDCA_ALLOW_REGISTRATION?.trim() || "true";
  if (rawRegistration !== "true" && rawRegistration !== "false") {
    fail(`PDCA_ALLOW_REGISTRATION 只能是 true 或 false：${rawRegistration}`);
  }
  const allowRegistration = rawRegistration === "true";

  const rawLocale = env.PDCA_DEFAULT_LOCALE?.trim() || "en";
  if (rawLocale !== "en" && rawLocale !== "zh-CN") {
    fail(`PDCA_DEFAULT_LOCALE 只能是 en 或 zh-CN：${rawLocale}`);
  }

  return {
    insecureDev,
    authSecret,
    authUrl,
    trustedOrigins: [...trustedOrigins],
    github: githubClientId ? { clientId: githubClientId, clientSecret: githubClientSecret! } : null,
    timezone,
    host,
    port,
    trustedProxyCidrs,
    metricsToken,
    allowRegistration,
    defaultLocale: rawLocale,
  };
}

/** Use an explicitly configured setup token, otherwise generate a high-entropy one. */
export function resolveSetupToken(env: NodeJS.ProcessEnv = process.env): {
  token: string;
  generated: boolean;
} {
  const configured = env.PDCA_SETUP_TOKEN?.trim();
  if (configured) {
    assertStrongSecret(configured, "PDCA_SETUP_TOKEN");
    return { token: configured, generated: false };
  }
  return { token: randomBytes(32).toString("base64url"), generated: true };
}
