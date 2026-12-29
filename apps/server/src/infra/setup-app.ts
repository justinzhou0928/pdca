import { createHash, timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import pg from "pg";
import type { AppEnv } from "./http.js";
import type { DatabaseSelection } from "./database-config.js";
import { isPostgresUrl } from "./database-config.js";
import { mountWebAssets } from "./web-static.js";
import type { RuntimeStatus } from "@pdca/shared";
import { readServerConfig } from "./config.js";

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

const adminSchema = z.object({
  name: z.string().trim().max(80, "显示名称最多 80 个字符").optional(),
  email: z.string().trim().toLowerCase().email("请输入有效邮箱").max(254, "邮箱过长"),
  password: z.string().min(10, "管理员密码至少 10 个字符").max(128, "管理员密码过长"),
});

const completeDatabaseSchema = z.object({
  database: selectionSchema,
  admin: adminSchema,
});
const completeAdminSchema = z.object({ admin: adminSchema });

export type SetupStage = "database" | "admin";
export interface SetupAdminInput {
  name?: string;
  email: string;
  password: string;
}
export interface SetupCompletion {
  database?: DatabaseSelection;
  admin: SetupAdminInput;
}

export interface SetupAppDeps {
  webDir: string | null;
  stage: SetupStage;
  setupToken: string;
  /** Initialize the database (first stage), save config, create admin and switch the HTTP handler. */
  onComplete(completion: SetupCompletion): Promise<void>;
}

function errorBody(code: string, message: string) {
  return { error: { code, message } };
}

function tokenMatches(expected: string, supplied: string): boolean {
  const expectedDigest = createHash("sha256").update(expected).digest();
  const suppliedDigest = createHash("sha256").update(supplied).digest();
  return timingSafeEqual(expectedDigest, suppliedDigest);
}

function databaseErrorMessage(error: unknown): string {
  const record = error as {
    code?: string;
    message?: string;
    cause?: { code?: string; message?: string };
  };
  const code = record.code ?? record.cause?.code;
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
      return "数据库连接或初始化失败，请检查连接信息并查看服务端日志。";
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
  setup.get("/status", (c) =>
    c.json({
      setupRequired: true,
      desktop: false,
      setupStage: deps.stage,
      defaultLocale: readServerConfig().defaultLocale,
    } satisfies RuntimeStatus),
  );

  setup.use(
    "*",
    bodyLimit({
      maxSize: 32 * 1024,
      onError: (c) => c.json(errorBody("PAYLOAD_TOO_LARGE", "请求内容过大"), 413),
    }),
  );
  setup.use("*", async (c: Context<AppEnv>, next) => {
    const supplied = c.req.header("x-setup-token") ?? "";
    if (!tokenMatches(deps.setupToken, supplied)) {
      return c.json(errorBody("INVALID_SETUP_TOKEN", "安装令牌无效，请查看服务端启动日志"), 401);
    }
    await next();
  });

  setup.post("/test", async (c) => {
    if (deps.stage !== "database") {
      return c.json(errorBody("NOT_AVAILABLE", "当前阶段不需要测试数据库连接"), 409);
    }
    const body: unknown = await c.req.json().catch(() => null);
    const parsed = selectionSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        errorBody("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "数据库设置无效"),
        400,
      );
    }
    if (parsed.data.type === "postgresql") {
      try {
        await testPostgresConnection(parsed.data.url.trim());
      } catch (error) {
        return c.json(errorBody("CONNECTION_FAILED", databaseErrorMessage(error)), 400);
      }
    }
    return c.json({
      ok: true,
      message:
        parsed.data.type === "postgresql"
          ? "PostgreSQL 连接成功，可以保存并开始使用。"
          : "内置数据库不需要单独测试，保存时会自动初始化。",
    });
  });

  let applying = false;
  setup.post("/apply", async (c) => {
    if (applying) {
      return c.json(errorBody("SETUP_BUSY", "安装正在进行，请稍候"), 409);
    }
    // Claim the mutex before any await so two slow bodies cannot enter initialization together.
    applying = true;
    try {
      const body: unknown = await c.req.json().catch(() => null);
      const parsed =
        deps.stage === "database"
          ? completeDatabaseSchema.safeParse(body)
          : completeAdminSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          errorBody("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "安装信息无效"),
          400,
        );
      }
      if (deps.stage === "database") {
        const input = parsed.data as z.infer<typeof completeDatabaseSchema>;
        await deps.onComplete({ database: input.database, admin: input.admin });
      } else {
        const input = parsed.data as z.infer<typeof completeAdminSchema>;
        await deps.onComplete({ admin: input.admin });
      }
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
  // Liveness must not depend on setup completion; readiness stays false until the database
  // and administrator are configured and the main application takes over.
  app.get("/api/livez", (c) => c.json({ status: "ok", time: Date.now() }));
  app.get("/api/readyz", (c) => c.json({ status: "not_ready", time: Date.now() }, 503));
  app.all("/api/*", (c) =>
    c.json(errorBody("SETUP_REQUIRED", "系统尚未完成初始化，请先完成浏览器中的安装向导"), 503),
  );
  if (deps.webDir) {
    mountWebAssets(app, deps.webDir);
  } else {
    app.get("/", (c) =>
      c.text(
        "PDCA 尚未完成初始化。请先构建前端（npm run build），再在浏览器中打开本地址完成安装。",
      ),
    );
  }
  return app;
}
