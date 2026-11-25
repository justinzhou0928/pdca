import { and, eq, lt, or, type AnyColumn, type SQL } from "drizzle-orm";
import type { PageResult } from "@pdca/shared";
import { AppError } from "./errors.js";

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

export interface CursorValue {
  /** 排序键的毫秒时间戳 */
  time: number;
  id: number;
}

/** 游标对客户端不透明，只用 base64url 编码，避免被手工拼装。 */
export function encodeCursor(time: Date | number, id: number): string {
  const ms = time instanceof Date ? time.getTime() : time;
  return Buffer.from(`${ms}:${id}`, "utf8").toString("base64url");
}

export function decodeCursor(raw: string | undefined | null): CursorValue | null {
  if (!raw) return null;

  const text = Buffer.from(raw, "base64url").toString("utf8");
  const match = /^(\d{10,16}):(\d+)$/.exec(text);
  if (!match) {
    throw new AppError("VALIDATION_ERROR", "分页游标不合法", 400);
  }

  const time = Number(match[1]);
  const id = Number(match[2]);
  if (!Number.isSafeInteger(time) || !Number.isSafeInteger(id)) {
    throw new AppError("VALIDATION_ERROR", "分页游标不合法", 400);
  }

  return { time, id };
}

export function resolveLimit(raw: number | undefined): number {
  if (raw === undefined) return DEFAULT_PAGE_SIZE;
  if (raw < 1) return 1;
  return Math.min(raw, MAX_PAGE_SIZE);
}

/** 键集分页条件：(time, id) 严格小于游标，避免偏移分页的重复与漏行。 */
export function keysetCondition(
  timeColumn: AnyColumn,
  idColumn: AnyColumn,
  cursor: CursorValue | null,
): SQL | undefined {
  if (!cursor) return undefined;
  const at = new Date(cursor.time);
  return or(lt(timeColumn, at), and(eq(timeColumn, at), lt(idColumn, cursor.id)));
}

/** 把「多取一条」的结果裁成正式分页，不额外统计总数。 */
export function toPage<T>(
  rows: T[],
  limit: number,
  cursorOf: (row: T) => string,
): PageResult<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];

  return {
    items,
    nextCursor: hasMore && last ? cursorOf(last) : null,
  };
}
