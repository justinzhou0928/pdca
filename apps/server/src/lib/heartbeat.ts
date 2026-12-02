/**
 * Uptime Kuma 推送心跳（可选）。
 *
 * Kuma 的 Push 监控要求服务按固定间隔 GET 一个带 token 的地址；超过「间隔 + 宽限」
 * 没收到就判定 DOWN。这里先做一次数据库探活，再推送：数据库不可用时宁可让 Kuma
 * 超时判 DOWN，也不上报一个虚假的 UP。
 *
 * 仅在配置 KUMA_PUSH_URL 时启用；Kuma 能直接访问 /api/health 时优先用 HTTP 监控，
 * 不需要这段逻辑。
 */
export interface KumaHeartbeatOptions {
  url: string;
  intervalMs: number;
  check: () => Promise<unknown>;
}

const MIN_INTERVAL_MS = 5_000;
const ERROR_LOG_INTERVAL_MS = 5 * 60_000;

export function startKumaHeartbeat({ url, intervalMs, check }: KumaHeartbeatOptions): () => void {
  const safeInterval = Number.isFinite(intervalMs) && intervalMs >= MIN_INTERVAL_MS ? intervalMs : 30_000;
  let stopped = false;
  let lastErrorAt = 0;

  async function ping(): Promise<void> {
    if (stopped) return;

    try {
      await check();
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      const now = Date.now();
      // 每 5 分钟只记一次，避免 Kuma 长时间不可达时刷满日志。
      if (now - lastErrorAt >= ERROR_LOG_INTERVAL_MS) {
        lastErrorAt = now;
        console.warn(`[pdca] Kuma 心跳失败：${(error as Error).message}`);
      }
    }
  }

  void ping();
  const timer = setInterval(() => void ping(), safeInterval);
  timer.unref();

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}