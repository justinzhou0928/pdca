import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** 仓库根目录（apps/server/src/lib 往上三级）。 */
export function repoRoot(): string {
  return path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..", "..");
}

/**
 * 加载根目录 `.env.local`（Node 20.12+）。
 * 已存在的环境变量优先，不会被文件覆盖，方便测试与 e2e 注入覆盖值。
 */
export function loadLocalEnv(): void {
  const file = path.join(repoRoot(), ".env.local");
  if (!existsSync(file)) return;
  const load = (process as { loadEnvFile?: (path: string) => void }).loadEnvFile;
  load?.call(process, file);
}
