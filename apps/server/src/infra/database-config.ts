import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { repoRoot } from "./env.js";

export type DatabaseSelection = { type: "pglite" } | { type: "postgresql"; url: string };

export type DatabaseResolution =
  | { kind: "configured"; engine: "pglite"; source: "config" | "existing-data" | "default" }
  | { kind: "configured"; engine: "postgresql"; source: "env" | "config"; url: string }
  | { kind: "setup-required" }
  | { kind: "error"; message: string };

export interface ResolveDatabaseOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  configPath?: string;
  /** null means the file is absent; undefined means read it from disk. */
  configText?: string | null;
  pgliteDataExists?: boolean;
}

function dataDirFromEnv(env: NodeJS.ProcessEnv): string {
  return path.resolve(env.PDCA_DATA_DIR?.trim() || path.join(repoRoot(), "data", "pglite"));
}

/** Database selection file. Default: pdca.config.json beside the PGlite data directory. */
export function databaseConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(path.dirname(dataDirFromEnv(env)), "pdca.config.json");
}

export function isPostgresUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === "postgres:" || parsed.protocol === "postgresql:") &&
      Boolean(parsed.hostname || parsed.searchParams.get("host"))
    );
  } catch {
    return false;
  }
}

function parseConfig(configText: string, configPath: string): DatabaseSelection | string {
  let document: unknown;
  try {
    document = JSON.parse(configText);
  } catch {
    return `数据库配置文件不是有效的 JSON：${configPath}`;
  }
  if (!document || typeof document !== "object") return `数据库配置文件格式无效：${configPath}`;
  const record = document as { version?: unknown; database?: unknown };
  if (record.version !== 1 || !record.database || typeof record.database !== "object") {
    return `数据库配置文件缺少 version 或 database，请删除后重新初始化：${configPath}`;
  }
  const database = record.database as { type?: unknown; url?: unknown };
  if (database.type === "pglite") return { type: "pglite" };
  if (database.type === "postgresql") {
    const url = typeof database.url === "string" ? database.url.trim() : "";
    if (!isPostgresUrl(url)) return `数据库配置文件中的 PostgreSQL 连接串无效：${configPath}`;
    return { type: "postgresql", url };
  }
  return `数据库配置文件中的 database.type 必须是 pglite 或 postgresql：${configPath}`;
}

/**
 * Resolution order:
 *   DATABASE_URL env > saved pdca.config.json > existing PGlite data > setup wizard > default PGlite.
 * Existing deployments are therefore never trapped by the first-run wizard.
 */
export function resolveDatabase(options: ResolveDatabaseOptions = {}): DatabaseResolution {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const configPath = options.configPath ?? databaseConfigPath(env);

  const envUrl = env.DATABASE_URL?.trim();
  if (envUrl) return { kind: "configured", engine: "postgresql", source: "env", url: envUrl };

  const setupSetting = env.PDCA_SETUP?.trim().toLowerCase() || "auto";
  if (!["auto", "on", "off"].includes(setupSetting)) {
    return { kind: "error", message: "PDCA_SETUP 只能是 auto、on 或 off" };
  }

  let configText = options.configText;
  if (configText === undefined) {
    try {
      configText = existsSync(configPath) ? readFileSync(configPath, "utf8") : null;
    } catch (error) {
      return {
        kind: "error",
        message: `无法读取数据库配置文件 ${configPath}：${(error as Error).message}`,
      };
    }
  }
  if (configText !== null) {
    const parsed = parseConfig(configText, configPath);
    if (typeof parsed === "string") return { kind: "error", message: parsed };
    return parsed.type === "pglite"
      ? { kind: "configured", engine: "pglite", source: "config" }
      : { kind: "configured", engine: "postgresql", source: "config", url: parsed.url };
  }

  const dataExists =
    options.pgliteDataExists ?? existsSync(path.join(dataDirFromEnv(env), "PG_VERSION"));
  if (dataExists) return { kind: "configured", engine: "pglite", source: "existing-data" };

  const autoSetup =
    platform === "linux" && env.NODE_ENV === "production" && env.PDCA_DESKTOP !== "1";
  if (setupSetting === "on" || (setupSetting === "auto" && autoSetup))
    return { kind: "setup-required" };
  return { kind: "configured", engine: "pglite", source: "default" };
}

/** Apply the resolved choice to the environment read by the database layer. */
export function applyDatabaseSelection(selection: DatabaseSelection): void {
  if (selection.type === "postgresql") process.env.DATABASE_URL = selection.url;
  else delete process.env.DATABASE_URL;
}

/** Persist the installer choice atomically with owner-only permissions where supported. */
export function writeDatabaseSelection(
  selection: DatabaseSelection,
  configPath = databaseConfigPath(),
): void {
  if (selection.type === "postgresql" && !isPostgresUrl(selection.url.trim())) {
    throw new Error("PostgreSQL 连接串格式无效");
  }
  const database: Record<string, string> =
    selection.type === "pglite"
      ? { type: "pglite" }
      : { type: "postgresql", url: selection.url.trim() };
  mkdirSync(path.dirname(configPath), { recursive: true });
  const tempPath = `${configPath}.${process.pid}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify({ version: 1, database }, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  renameSync(tempPath, configPath);
}
