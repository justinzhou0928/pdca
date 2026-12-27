import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError } from "zod";
import { AppError } from "./errors.js";
import { withTransaction, type PgDb, type PgPool, type ProjectContext } from "./db.js";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string | null;
}

export interface AppEnv {
  Variables: {
    user: SessionUser;
    pdca: {
      pool: PgPool;
      ctx: ProjectContext;
    };
  };
}

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

export function resolveLimit(raw: number | undefined): number {
  if (raw === undefined) return DEFAULT_PAGE_SIZE;
  if (raw < 1) return 1;
  return Math.min(raw, MAX_PAGE_SIZE);
}

/** Run an application use case in one transaction with the request's project context. */
export function runIn<T>(
  c: Context<AppEnv>,
  fn: (db: PgDb, ctx: ProjectContext) => Promise<T>,
): Promise<T> {
  const { pool, ctx } = c.var.pdca;
  return withTransaction(pool, ctx, fn);
}

function validationError(c: Context, error: ZodError): Response {
  const first = error.issues[0];
  const path = first?.path.join(".") ?? "";
  const message = first ? `${path ? `${path}：` : ""}${first.message}` : "参数校验失败";
  return c.json({ error: { code: "VALIDATION_ERROR", message } }, 400);
}

export interface ValidationResult {
  success: boolean;
  data?: unknown;
  error?: ZodError;
}

export function zodHook(result: ValidationResult, c: Context): Response | void {
  if (!result.success) return validationError(c, result.error as ZodError);
  return;
}

export function parseId(raw: string | undefined): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new AppError("VALIDATION_ERROR", "ID 不合法", 400);
  }
  return value;
}

export function errorHandler(error: Error, c: Context): Response {
  if (error instanceof AppError) {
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

  console.error("[unhandled]", error);
  return c.json({ error: { code: "INTERNAL_ERROR", message: "服务器内部错误" } }, 500);
}
