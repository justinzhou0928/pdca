import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError } from "zod";
import { AppError } from "./errors.js";
import { withProject, type PgDb, type PgPool, type ProjectContext } from "../db/pg/client.js";
import type { SessionUser } from "./session.js";

/** Hono 上下文变量：请求级数据库池 + 当前用户/项目。 */
export interface AppEnv {
  Variables: {
    user: SessionUser;
    pdca: {
      pool: PgPool;
      ctx: ProjectContext;
      user: SessionUser;
    };
  };
}

/** 在项目事务里执行一段业务逻辑（withProject 已设置 app.project_id / app.user_id）。 */
export function runIn<T>(
  c: Context<AppEnv>,
  fn: (db: PgDb, ctx: ProjectContext) => Promise<T>,
): Promise<T> {
  const { pool, ctx } = c.var.pdca;
  return withProject(pool, ctx, fn);
}

/** 统一错误响应结构：{ error: { code, message } } */
export function validationError(c: Context, error: ZodError) {
  const first = error.issues[0];
  const path = first?.path.join(".") ?? "";
  const message = first ? `${path ? `${path}：` : ""}${first.message}` : "参数校验失败";
  return c.json({ error: { code: "VALIDATION_ERROR", message } }, 400);
}

/** 供 @hono/zod-validator 复用，保证错误结构统一 */
export type ValidationResult =
  | { success: true; data: unknown }
  | { success: false; error: ZodError };

export function zodHook(result: ValidationResult, c: Context): Response | void {
  if (!result.success) {
    return validationError(c, result.error);
  }
  return;
}

export function parseId(raw: string | undefined): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new AppError("VALIDATION_ERROR", "ID 不合法", 400);
  }
  return value;
}

export function errorHandler(error: Error, c: Context) {
  if (error instanceof AppError) {
    return c.json(
      { error: { code: error.code, message: error.message } },
      error.status as ContentfulStatusCode,
    );
  }

  // PostgreSQL RLS 策略拒绝（跨项目写入等）：统一转 403。Drizzle 会把 pg 错误包在 cause 里。
  const pgCode = (error as { code?: string }).code ?? (error as { cause?: { code?: string } }).cause?.code;
  if (pgCode === "42501") {
    return c.json(
      { error: { code: "FORBIDDEN", message: "操作被项目隔离策略拒绝" } },
      403 as ContentfulStatusCode,
    );
  }

  console.error("[unhandled]", error);
  return c.json(
    { error: { code: "INTERNAL_ERROR", message: "服务器内部错误" } },
    500,
  );
}