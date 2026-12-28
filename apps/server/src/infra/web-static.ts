import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Hono } from "hono";
import type { AppEnv } from "./http.js";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

/** PDCA_WEB_DIR wins (desktop / custom deployments); otherwise use the monorepo web build. */
export function resolveWebDir(): string | null {
  const candidates = [
    process.env.PDCA_WEB_DIR?.trim(),
    fileURLToPath(new URL("../../../web/dist", import.meta.url)),
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const dir = resolve(candidate);
    if (existsSync(join(dir, "index.html"))) return dir;
  }
  return null;
}

/**
 * Serve the built React SPA from the API process. Unknown paths without a file extension
 * fall back to index.html so client-side routes such as /join and /objectives/12 work.
 */
export function mountWebAssets(app: Hono<AppEnv>, webDir: string): void {
  const root = resolve(webDir);
  app.on(["GET", "HEAD"], "*", async (c) => {
    let requestPath: string;
    try {
      requestPath = decodeURIComponent(c.req.path);
    } catch {
      return c.text("Bad Request", 400);
    }
    if (requestPath === "/api" || requestPath.startsWith("/api/")) {
      return c.json({ error: { code: "NOT_FOUND", message: "接口不存在" } }, 404);
    }

    const candidate = resolve(root, "." + requestPath);
    if (candidate !== root && !candidate.startsWith(root + sep)) return c.text("Not Found", 404);
    let file = candidate;
    let info = await stat(file).catch(() => null);
    if (!info || !info.isFile()) {
      // Missing static assets should stay 404; only route-like paths get the SPA shell.
      if (extname(requestPath) && requestPath !== "/") return c.text("Not Found", 404);
      file = join(root, "index.html");
      info = await stat(file).catch(() => null);
      if (!info || !info.isFile()) return c.notFound();
    }

    const extension = extname(file).toLowerCase();
    const relative = file.slice(root.length);
    const immutable = relative.startsWith(`${sep}assets${sep}`);
    const headers = {
      "Content-Type": CONTENT_TYPES[extension] ?? "application/octet-stream",
      "Cache-Control": immutable
        ? "public, max-age=31536000, immutable"
        : extension === ".html"
          ? "no-cache"
          : "public, max-age=3600",
    };
    if (c.req.method === "HEAD") return c.body(null, 200, headers);
    try {
      const body = await readFile(file);
      return c.body(new Uint8Array(body), 200, headers);
    } catch {
      return c.notFound();
    }
  });
}
