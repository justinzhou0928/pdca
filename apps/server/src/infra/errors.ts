export type ErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NO_PROJECT"
  | "CONFLICT"
  | "INVALID_STATE_TRANSITION"
  | "INTERNAL_ERROR";

export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 500;

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: ErrorStatus;

  constructor(code: ErrorCode, message: string, status: ErrorStatus) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
  }
}

export const badRequest = (message: string): AppError =>
  new AppError("VALIDATION_ERROR", message, 400);

export const notFound = (message: string): AppError => new AppError("NOT_FOUND", message, 404);

export const unauthorized = (message = "请先登录"): AppError =>
  new AppError("UNAUTHORIZED", message, 401);

export const forbidden = (message = "没有权限执行此操作"): AppError =>
  new AppError("FORBIDDEN", message, 403);

export const conflict = (message: string): AppError => new AppError("CONFLICT", message, 409);

export const invalidTransition = (message: string): AppError =>
  new AppError("INVALID_STATE_TRANSITION", message, 409);
