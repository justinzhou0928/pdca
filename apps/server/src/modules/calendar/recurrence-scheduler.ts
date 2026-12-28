import type { PgPool } from "../../infra/db.js";
import { recurringTasksCreatedTotal } from "../../infra/metrics.js";
import { materializeRecurringTasks } from "./recurrence-service.js";

const DEFAULT_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Extend recurring task horizons in a bounded background job. All database work runs under the
 * same exclusive lease as HTTP requests, so PGlite's single connection never interleaves.
 */
export function startRecurringScheduler(
  pool: PgPool,
  options: { intervalMs?: number; now?: () => Date } = {},
): () => void {
  let stopped = false;
  let running = false;
  const now = options.now ?? (() => new Date());
  const tick = async (): Promise<void> => {
    if (stopped || running) return;
    running = true;
    try {
      const created = await pool.exclusive(() => materializeRecurringTasks(pool, now()));
      if (created > 0) {
        recurringTasksCreatedTotal.inc(created);
        console.log(`[recurrence] 已生成 ${created} 个周期任务`);
      }
    } catch (error) {
      console.error("[recurrence] 周期任务生成失败", error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), options.intervalMs ?? DEFAULT_INTERVAL_MS);
  timer.unref();
  void tick();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
