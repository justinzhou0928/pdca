export type ErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "INVALID_STATE_TRANSITION"
  | "ARCHIVED_ITEM"
  | "REVIEW_REQUIRES_REASON"
  | "ALREADY_ARCHIVED"
  | "ACTION_ALREADY_CONVERTED"
  | "LAST_ADMIN"
  | "USER_HAS_DATA"
  | "NON_PERSONAL_SPACE"
  | "CANNOT_DELETE_SELF"
  | "UNAUTHORIZED"
  | "NO_TENANT"
  | "FORBIDDEN"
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

export function badRequest(code: ErrorCode, message: string): AppError {
  return new AppError(code, message, 400);
}

export function notFound(message: string): AppError {
  return new AppError("NOT_FOUND", message, 404);
}

export function conflict(code: ErrorCode, message: string): AppError {
  return new AppError(code, message, 409);
}

export function invalidTransition(message: string): AppError {
  return new AppError("INVALID_STATE_TRANSITION", message, 409);
}

export function unauthorized(message = "请先登录"): AppError {
  return new AppError("UNAUTHORIZED", message, 401);
}

export function forbidden(code: ErrorCode, message: string): AppError {
  return new AppError(code, message, 403);
}
