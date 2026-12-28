import { Hono, type Context } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import pg from "pg";
import type { AppEnv } from "./http.js";
import type { DatabaseSelection } from "./database-config.js";
import { isPostgresUrl } from "./database-config.js";
import { mountWebAssets } from "./web-static.js";
import type { RuntimeStatus } from "@pdca/shared";

const selectionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("pglite") }),
  z.object({
    type: z.literal("postgresql"),
    url: z
      .string()
      .trim()
      .min(1, "请输入 PostgreSQL 连接串")
      .max(4000, "PostgreSQL 连接串过长")
      .refine(isPostgresUrl, "连接串需要以 postgresql:// 开头，并包含主机和数据库名"),
  }),
]);

export interface SetupAppDeps {
  webDir: string | null;
  /** Initialize the database, save the config file, and switch the HTTP handler. */
  onComplete(selection: DatabaseSelection): Promise<void>;
}

function errorBody(code: string, message: string) {
  return { error: { code, message } };
}

function parseSelection(body: unknown): { ok: true; selection: DatabaseSelection } | { ok: false; message: string } {
  const parsed = selectionSchema.safeParse(body);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "数据库设置无效" };
  return { ok: true, selection: parsed.data };
}

/** Only browser requests from the setup page itself may change the database selection. */
async function sameOriginOnly(c: Context<AppEnv>, next: () => Promise<void>): Promise<Response | void> {
  const origin = c.req.header("origin");
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      return c.json(errorBody("INVALID_ORIGIN", "请求来源无效"), 403);
    }
    const host = c.req.header("host")?.trim().toLowerCase();
    const forwardedHost = c.req.header("x-forwarded-host")?.split(",")[0]?.trim().toLowerCase();
    if (!host || (originHost !== host && originHost !== forwardedHost)) {
      return c.json(errorBody("INVALID_ORIGIN", "安装向导只接受当前站点的请求"), 403);
    }
  }
  await next();
}

function databaseErrorMessage(error: unknown): string {
  const record = error as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  const code = record.code ?? record.cause?.code;
  const raw = record.message ?? record.cause?.message ?? String(error);
  switch (code) {
    case "ECONNREFUSED":
      return "无法连接到 PostgreSQL：目标主机拒绝连接，请检查主机、端口和数据库服务是否已启动。";
    case "ENOTFOUND":
    case "EAI_AGAIN":
      return "找不到 PostgreSQL 主机，请检查主机名是否正确。";
    case "ETIMEDOUT":
      return "连接 PostgreSQL 超时，请检查网络和防火墙设置。";
    case "28P01":
    case "28000":
      return "PostgreSQL 拒绝了登录，请检查用户名、密码和认证配置。";
    case "3D000":
      return "指定的 PostgreSQL 数据库不存在，请先创建数据库。";
    default:
      return `数据库连接或初始化失败：${raw.slice(0, 300)}`;
  }
}

async function testPostgresConnection(url: string): Promise<void> {
  const client = new pg.Client({
    connectionString: url,
    application_name: "pdca-setup-check",
    connectionTimeoutMillis: 8000,
  });
  try {
    await client.connect();
    await client.query("select 1");
  } finally {
    await client.end().catch(() => undefined);
  }
}

export function createSetupApp(deps: SetupAppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.onError((error, c) => {
    console.error("[setup] unexpected error", error);
    return c.json(errorBody("SETUP_ERROR", "安装向导发生内部错误，请查看服务端日志"), 500);
  });
  app.use("*", secureHeaders());

  const setup = new Hono<AppEnv>();
  setup.use("*", sameOriginOnly);

  setup.get("/status", (c) =>
    c.json({ setupRequired: true, desktop: false } satisfies RuntimeStatus),
  );

  setup.post("/test", async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    const parsed = parseSelection(body);
    if (!parsed.ok) return c.json(errorBody("VALIDATION_ERROR", parsed.message), 400);
    if (parsed.selection.type === "postgresql") {
      try {
        await testPostgresConnection(parsed.selection.url.trim());
      } catch (error) {
        return c.json(errorBody("CONNECTION_FAILED", databaseErrorMessage(error)), 400);
      }
    }
    return c.json({
      ok: true,
      message:
        parsed.selection.type === "postgresql"
          ? "PostgreSQL 连接成功，可以保存并开始使用。"
          : "内置数据库不需要单独测试，保存时会自动初始化。",
    });
  });

  let applying = false;
  setup.post("/apply", async (c) => {
    if (applying) return c.json(errorBody("SETUP_BUSY", "安装正在进行，请稍候"), 409);
    const body: unknown = await c.req.json().catch(() => null);
    const parsed = parseSelection(body);
    if (!parsed.ok) return c.json(errorBody("VALIDATION_ERROR", parsed.message), 400);
    applying = true;
    try {
      if (parsed.selection.type === "postgresql") {
        try {
          await testPostgresConnection(parsed.selection.url.trim());
        } catch (error) {
          return c.json(errorBody("CONNECTION_FAILED", databaseErrorMessage(error)), 400);
        }
      }
      await deps.onComplete(parsed.selection);
      return c.json({ ok: true, message: "初始化完成" });
    } catch (error) {
      console.error("[setup] initialization failed", error);
      return c.json(errorBody("SETUP_FAILED", databaseErrorMessage(error)), 500);
    } finally {
      applying = false;
    }
  });

  app.route("/api/setup", setup);
  app.get("/api/health", (c) =>
    c.json({ status: "setup_required", time: Date.now(), database: null, setupRequired: true }),
  );
  app.all("/api/*", (c) =>
    c.json(
      errorBody("SETUP_REQUIRED", "系统尚未完成初始化，请先在浏览器中打开安装向导完成数据库设置"),
      503,
    ),
  );
  if (deps.webDir) {
    mountWebAssets(app, deps.webDir);
  } else {
    app.get("/", (c) =>
      c.text("PDCA 尚未完成初始化。请先构建前端（npm run build），再在浏览器中打开本地址完成安装向导。"),
    );
  }
  return app;
}
