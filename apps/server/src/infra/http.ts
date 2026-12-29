import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { AppError } from "./errors.js";
import { withTransaction, type PgDb, type PgPool, type ProjectContext } from "./db.js";
import { logger } from "./logger.js";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string | null;
  locale?: string | null;
}

export interface AppEnv {
  Variables: {
    requestId: string;
    user: SessionUser;
    pdca: {
      pool: PgPool;
      ctx: ProjectContext;
    };
  };
}

/** Run an application use case in one transaction with the request's project context. */
export function runIn<T>(
  c: Context<AppEnv>,
  fn: (db: PgDb, ctx: ProjectContext) => Promise<T>,
): Promise<T> {
  const { pool, ctx } = c.var.pdca;
  return withTransaction(pool, ctx, fn);
}

interface ValidationFailure {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>;
}

function validationError(c: Context, error: ValidationFailure): Response {
  const first = error.issues[0];
  const path = first?.path.join(".") ?? "";
  const message = first ? `${path ? `${path}：` : ""}${first.message}` : "参数校验失败";
  return c.json({ error: { code: "VALIDATION_ERROR", message } }, 400);
}

export interface ValidationResult {
  success: boolean;
  data?: unknown;
  error?: ValidationFailure;
}

export function zodHook(
  result: { success: boolean; error?: ValidationFailure },
  c: Context,
): Response | undefined {
  if (!result.success) return validationError(c, result.error as ValidationFailure);
  return undefined;
}

export function parseId(raw: string | undefined): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new AppError("VALIDATION_ERROR", "ID 不合法", 400);
  }
  return value;
}

export function errorHandler(error: Error, c: Context): Response {
  const requestId = c.get("requestId");
  if (error instanceof HTTPException) {
    logger.warn({ event: "http_rejected", requestId, status: error.status }, "request rejected");
    return error.getResponse();
  }
  if (error instanceof AppError) {
    logger.warn(
      { event: "request_rejected", requestId, code: error.code, status: error.status },
      "request rejected",
    );
    return c.json(
      { error: { code: error.code, message: error.message } },
      error.status as ContentfulStatusCode,
    );
  }

  const pgCode =
    (error as { code?: string }).code ?? (error as { cause?: { code?: string } }).cause?.code;

  if (pgCode === "42501") {
    return c.json({ error: { code: "FORBIDDEN", message: "没有执行该操作的权限" } }, 403);
  }
  if (pgCode === "23514" || pgCode === "22P02") {
    return c.json({ error: { code: "VALIDATION_ERROR", message: "数据不符合约束" } }, 400);
  }
  if (pgCode === "23503" || pgCode === "23505") {
    return c.json({ error: { code: "CONFLICT", message: "数据关联冲突，请刷新后重试" } }, 409);
  }

  logger.error({ event: "unhandled_error", requestId, err: error }, "unhandled error");
  return c.json({ error: { code: "INTERNAL_ERROR", message: "服务器内部错误" } }, 500);
}
