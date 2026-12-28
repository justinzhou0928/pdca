import type { RuntimeStatus } from "@pdca/shared";

/** Runtime mode is decided by the server, never inferred from the WebView user agent. */
export async function getRuntimeStatus(): Promise<RuntimeStatus> {
  const response = await fetch("/api/setup/status", { headers: { Accept: "application/json" } });
  const data = (await response.json().catch(() => null)) as
    | {
        setupRequired?: unknown;
        desktop?: unknown;
        setupStage?: unknown;
        error?: { message?: string };
      }
    | null;
  if (!response.ok) {
    throw new Error(data?.error?.message ?? `无法读取运行环境（${response.status}）`);
  }
  return {
    setupRequired: data?.setupRequired === true,
    desktop: data?.desktop === true,
    setupStage:
      data?.setupStage === "database" || data?.setupStage === "admin"
        ? data.setupStage
        : undefined,
  };
}
