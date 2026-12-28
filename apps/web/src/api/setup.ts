export type SetupDatabaseInput = { type: "pglite" } | { type: "postgresql"; url: string };
export type SetupAdminInput = { name?: string; email: string; password: string };
export interface SetupCompletionInput {
  database?: SetupDatabaseInput;
  admin: SetupAdminInput;
}

async function setupRequest<T>(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  headers.set("X-Setup-Token", token);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/setup${path}`, { ...init, headers });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const body = payload as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? `安装向导请求失败（${response.status}）`);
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
  return data.message ?? "连接测试通过。";
}

export async function completeSetup(input: SetupCompletionInput, token: string): Promise<void> {
  await setupRequest("/apply", token, { method: "POST", body: JSON.stringify(input) });
}
