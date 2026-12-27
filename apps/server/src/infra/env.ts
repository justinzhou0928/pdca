import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

/** Repository root: apps/server/{src,dist}/infra/ → four levels up. */
export function repoRoot(): string {
  return path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..", "..");
}

/**
 * Load repository-root environment files with the usual precedence:
 *   process environment  >  .env.local (personal override)  >  .env (shared defaults)
 *
 * Files are parsed explicitly so .env.local can override .env, and a UTF-8 BOM written by
 * Windows editors is stripped before parsing.
 */
export function loadLocalEnv(): void {
  const fromProcess = new Set(Object.keys(process.env));
  const merged: Record<string, string> = {};
  for (const name of [".env", ".env.local"]) {
    const file = path.join(repoRoot(), name);
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    Object.assign(merged, parseEnv(text));
  }
  for (const [key, value] of Object.entries(merged)) {
    if (!fromProcess.has(key)) process.env[key] = value;
  }
}
