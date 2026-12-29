import i18n from "../i18n";

export type SetupDatabaseInput = { type: "pglite" } | { type: "postgresql"; url: string };
export type SetupAdminInput = { name?: string; email: string; password: string };
export interface SetupCompletionInput {
  database?: SetupDatabaseInput;
  admin: SetupAdminInput;
}

async function setupRequest<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  headers.set("X-Setup-Token", token);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/setup${path}`, { ...init, headers });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const body = payload as { error?: { code?: string; message?: string } } | null;
    const code = body?.error?.code;
    const known: Record<string, string> = {
      INVALID_SETUP_TOKEN: "setup.error.token",
      PAYLOAD_TOO_LARGE: "setup.error.payload",
      NOT_AVAILABLE: "setup.error.unavailable",
      SETUP_BUSY: "setup.error.busy",
      SETUP_REQUIRED: "setup.error.required",
    };
    const key = code ? known[code] : undefined;
    const message =
      (key && i18n.t(key)) ||
      (i18n.resolvedLanguage === "zh-CN" && body?.error?.message) ||
      i18n.t("setup.error.generic");
    throw new Error(message);
  }
  return payload as T;
}

export async function testSetupDatabase(
  selection: SetupDatabaseInput,
  token: string,
): Promise<string> {
  const data = await setupRequest<{ message?: string }>("/test", token, {
    method: "POST",
    body: JSON.stringify(selection),
  });
  return data.message && i18n.resolvedLanguage === "zh-CN"
    ? data.message
    : i18n.t("setup.testPassed");
}

export async function completeSetup(input: SetupCompletionInput, token: string): Promise<void> {
  await setupRequest("/apply", token, { method: "POST", body: JSON.stringify(input) });
}
