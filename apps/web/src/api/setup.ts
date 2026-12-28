export type SetupDatabaseInput = { type: "pglite" } | { type: "postgresql"; url: string };

async function setupRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/setup${path}`, { ...init, headers });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const body = payload as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? `安装向导请求失败（${response.status}）`);
  }
  return payload as T;
}

export async function getSetupStatus(): Promise<{ setupRequired: boolean }> {
  const data = await setupRequest<{ setupRequired?: unknown }>("/status");
  return { setupRequired: data.setupRequired === true };
}

export async function testSetupDatabase(selection: SetupDatabaseInput): Promise<string> {
  const data = await setupRequest<{ message?: string }>("/test", {
    method: "POST",
    body: JSON.stringify(selection),
  });
  return data.message ?? "连接测试通过。";
}

export async function completeSetup(selection: SetupDatabaseInput): Promise<void> {
  await setupRequest("/apply", { method: "POST", body: JSON.stringify(selection) });
}
