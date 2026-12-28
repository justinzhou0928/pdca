import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppEnv } from "./http.js";
import { mountWebAssets, resolveWebDir } from "./web-static.js";

let root: string;
let app: Hono<AppEnv>;

beforeAll(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "pdca-web-static-"));
  mkdirSync(path.join(root, "assets"));
  writeFileSync(path.join(root, "index.html"), "<!doctype html><div id=\"root\"></div>");
  writeFileSync(path.join(root, "assets", "app.js"), "console.log('app')");
  app = new Hono<AppEnv>();
  mountWebAssets(app, root);
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("static web asset serving", () => {
  it("serves files, immutable assets and SPA fallback routes", async () => {
    const index = await app.request("http://localhost/");
    expect(index.status).toBe(200);
    expect(index.headers.get("content-type")).toContain("text/html");
    expect(index.headers.get("cache-control")).toBe("no-cache");
    const fallback = await app.request("http://localhost/objectives/42");
    expect(fallback.status).toBe(200);
    expect(await fallback.text()).toContain("id=\"root\"");
    const asset = await app.request("http://localhost/assets/app.js");
    expect(asset.status).toBe(200);
    expect(asset.headers.get("cache-control")).toContain("immutable");
    expect(await asset.text()).toContain("console.log");
    const head = await app.request("http://localhost/assets/app.js", { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
  });

  it("does not serve API misses, unknown assets or traversal paths", async () => {
    const api = await app.request("http://localhost/api/does-not-exist");
    expect(api.status).toBe(404);
    expect(api.headers.get("content-type")).toContain("application/json");
    const missing = await app.request("http://localhost/assets/missing.js");
    expect(missing.status).toBe(404);
    const traversal = await app.request("http://localhost/..%2f..%2fWindows%2Fwin.ini");
    expect(traversal.status).toBe(404);
    const badEncoding = await app.request("http://localhost/%E0%A4%A");
    expect(badEncoding.status).toBe(400);
  });

  it("resolves an explicitly configured web directory", () => {
    const previous = process.env.PDCA_WEB_DIR;
    process.env.PDCA_WEB_DIR = root;
    try {
      expect(resolveWebDir()).toBe(path.resolve(root));
      process.env.PDCA_WEB_DIR = path.join(root, "missing");
      const fallback = resolveWebDir();
      expect(fallback === null || fallback !== path.join(root, "missing")).toBe(true);
    } finally {
      if (previous === undefined) delete process.env.PDCA_WEB_DIR;
      else process.env.PDCA_WEB_DIR = previous;
    }
  });
});
