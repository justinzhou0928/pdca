import type { RuntimeStatus } from "@pdca/shared";
import i18n from "../i18n";

/** Runtime mode is decided by the server, never inferred from the WebView user agent. */
export async function getRuntimeStatus(): Promise<RuntimeStatus> {
  const response = await fetch("/api/setup/status", { headers: { Accept: "application/json" } });
  const data = (await response.json().catch(() => null)) as {
    setupRequired?: unknown;
    desktop?: unknown;
    setupStage?: unknown;
    defaultLocale?: unknown;
    dataDir?: unknown;
    logDir?: unknown;
    error?: { message?: string };
  } | null;
  if (!response.ok) {
    throw new Error(`${i18n.t("errors.runtimeUnavailable")} (${response.status})`);
  }
  return {
    setupRequired: data?.setupRequired === true,
    desktop: data?.desktop === true,
    setupStage:
      data?.setupStage === "database" || data?.setupStage === "admin" ? data.setupStage : undefined,
    defaultLocale:
      data?.defaultLocale === "zh-CN" || data?.defaultLocale === "en"
        ? data.defaultLocale
        : undefined,
    dataDir: typeof data?.dataDir === "string" ? data.dataDir : undefined,
    logDir: typeof data?.logDir === "string" ? data.logDir : undefined,
  };
}
