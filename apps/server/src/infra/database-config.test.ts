import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyDatabaseSelection,
  databaseConfigPath,
  isPostgresUrl,
  resolveDatabase,
  writeDatabaseSelection,
} from "./database-config.js";

const tempDirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pdca-config-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  delete process.env.DATABASE_URL;
});

describe("resolveDatabase", () => {
  it("uses DATABASE_URL from the environment ahead of the config file", () => {
    const result = resolveDatabase({
      env: { DATABASE_URL: "postgresql://u:p@db:5432/pdca" },
      configText: JSON.stringify({ version: 1, database: { type: "pglite" } }),
      platform: "linux",
    });
    expect(result).toEqual({
      kind: "configured",
      engine: "postgresql",
      source: "env",
      url: "postgresql://u:p@db:5432/pdca",
    });
  });

  it("reads a PostgreSQL selection from the saved config file", () => {
    const result = resolveDatabase({
      env: {},
      configText: JSON.stringify({
        version: 1,
        database: { type: "postgresql", url: "postgresql://u:p@db:5432/pdca" },
      }),
      platform: "linux",
    });
    expect(result).toEqual({
      kind: "configured",
      engine: "postgresql",
      source: "config",
      url: "postgresql://u:p@db:5432/pdca",
    });
  });

  it("reads a PGlite selection and does not re-enter setup", () => {
    const result = resolveDatabase({
      env: { NODE_ENV: "production", PDCA_SETUP: "on" },
      configText: JSON.stringify({ version: 1, database: { type: "pglite" } }),
      platform: "linux",
    });
    expect(result).toEqual({ kind: "configured", engine: "pglite", source: "config" });
  });

  it("recognizes existing PGlite data as an existing deployment", () => {
    const result = resolveDatabase({
      env: { NODE_ENV: "production" },
      configText: null,
      pgliteDataExists: true,
      platform: "linux",
    });
    expect(result).toEqual({ kind: "configured", engine: "pglite", source: "existing-data" });
  });

  it("requires setup on a fresh Linux production startup", () => {
    expect(
      resolveDatabase({
        env: { NODE_ENV: "production" },
        configText: null,
        pgliteDataExists: false,
        platform: "linux",
      }),
    ).toEqual({ kind: "setup-required" });
  });

  it("does not require setup in development, on Windows, for the desktop app, or when disabled", () => {
    const fresh = { configText: null, pgliteDataExists: false } as const;
    expect(resolveDatabase({ ...fresh, env: {}, platform: "linux" })).toMatchObject({
      engine: "pglite",
      source: "default",
    });
    expect(
      resolveDatabase({ ...fresh, env: { NODE_ENV: "production" }, platform: "win32" }),
    ).toMatchObject({
      engine: "pglite",
      source: "default",
    });
    expect(
      resolveDatabase({
        ...fresh,
        env: { NODE_ENV: "production", PDCA_DESKTOP: "1" },
        platform: "linux",
      }),
    ).toMatchObject({ engine: "pglite", source: "default" });
    expect(
      resolveDatabase({
        ...fresh,
        env: { NODE_ENV: "production", PDCA_SETUP: "off" },
        platform: "linux",
      }),
    ).toMatchObject({ engine: "pglite", source: "default" });
    expect(resolveDatabase({ ...fresh, env: { PDCA_SETUP: "on" }, platform: "win32" })).toEqual({
      kind: "setup-required",
    });
  });

  it("reports malformed config files, bad URLs and invalid mode values", () => {
    expect(resolveDatabase({ env: {}, configText: "not json", platform: "linux" })).toMatchObject({
      kind: "error",
    });
    expect(
      resolveDatabase({
        env: {},
        configText: JSON.stringify({
          version: 1,
          database: { type: "postgresql", url: "mysql://u:p@db/x" },
        }),
        platform: "linux",
      }),
    ).toMatchObject({ kind: "error" });
    expect(resolveDatabase({ env: { PDCA_SETUP: "sometimes" }, platform: "linux" })).toMatchObject({
      kind: "error",
    });
  });
});

describe("database config file", () => {
  it("writes and reloads both database selections", () => {
    const dir = tempDir();
    const configPath = path.join(dir, "pdca.config.json");
    writeDatabaseSelection({ type: "pglite" }, configPath);
    expect(
      resolveDatabase({ env: {}, configPath, pgliteDataExists: false, platform: "linux" }),
    ).toEqual({
      kind: "configured",
      engine: "pglite",
      source: "config",
    });

    writeDatabaseSelection(
      { type: "postgresql", url: "postgres://pdca:secret@db:5432/pdca" },
      configPath,
    );
    expect(
      resolveDatabase({ env: {}, configPath, pgliteDataExists: false, platform: "linux" }),
    ).toEqual({
      kind: "configured",
      engine: "postgresql",
      source: "config",
      url: "postgres://pdca:secret@db:5432/pdca",
    });
    expect(JSON.parse(readFileSync(configPath, "utf8"))).toMatchObject({
      version: 1,
      database: { type: "postgresql" },
    });
  });

  it("derives the config path beside the PGlite data directory", () => {
    const dir = tempDir();
    expect(databaseConfigPath({ PDCA_DATA_DIR: path.join(dir, "pglite") })).toBe(
      path.join(dir, "pdca.config.json"),
    );
  });

  it("applies the selection to DATABASE_URL and clears it for PGlite", () => {
    applyDatabaseSelection({ type: "postgresql", url: "postgresql://u:p@db:5432/pdca" });
    expect(process.env.DATABASE_URL).toBe("postgresql://u:p@db:5432/pdca");
    applyDatabaseSelection({ type: "pglite" });
    expect(process.env.DATABASE_URL).toBeUndefined();
  });

  it("recognizes valid PostgreSQL URLs", () => {
    expect(isPostgresUrl("postgresql://u:p@db:5432/pdca")).toBe(true);
    expect(isPostgresUrl("postgres://u:p@db/pdca")).toBe(true);
    expect(isPostgresUrl("http://db/pdca")).toBe(false);
    expect(isPostgresUrl("not a url")).toBe(false);
  });
});
