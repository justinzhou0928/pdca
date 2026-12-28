import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Stages the production web/server runtime inside desktop/runtime:
 *   runtime/package.json + production node_modules
 *   runtime/apps/server/dist, runtime/apps/web/dist, runtime/packages/shared/dist
 * Electron Builder ships this folder as extraResources and the main process starts it with
 * ELECTRON_RUN_AS_NODE, so the desktop app uses the same server, schema and migrations as the web build.
 */
const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = resolve(here, "..");
const repoRoot = resolve(desktopDir, "..");
const runtimeDir = join(desktopDir, "runtime");

function requireFile(relative, hint) {
  const file = join(repoRoot, relative);
  if (!existsSync(file)) {
    console.error(`[desktop] 缺少 ${relative}：${hint}`);
    process.exit(1);
  }
}

requireFile("apps/web/dist/index.html", "请先在仓库根目录运行 npm run build");
requireFile("apps/server/dist/index.js", "请先在仓库根目录运行 npm run build");
requireFile("packages/shared/dist/index.js", "请先在仓库根目录运行 npm run build");

rmSync(runtimeDir, { recursive: true, force: true });
mkdirSync(runtimeDir, { recursive: true });

const manifests = [
  "package.json",
  "package-lock.json",
  "packages/shared/package.json",
  "apps/server/package.json",
  "apps/web/package.json",
];
for (const file of manifests) {
  const target = join(runtimeDir, file);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(repoRoot, file), target);
}

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
console.log("[desktop] 安装生产依赖（仅 server / shared / web 的运行依赖）…");
const command = process.platform === "win32" ? "cmd.exe" : npm;
const args = process.platform === "win32"
  ? ["/d", "/s", "/c", `${npm} ci --omit=dev --no-audit --no-fund`]
  : ["ci", "--omit=dev", "--no-audit", "--no-fund"];
execFileSync(command, args, { cwd: runtimeDir, stdio: "inherit" });

const copies = [
  ["packages/shared/dist", "packages/shared/dist"],
  ["apps/server/dist", "apps/server/dist"],
  ["apps/web/dist", "apps/web/dist"],
];
for (const [from, to] of copies) {
  const target = join(runtimeDir, to);
  mkdirSync(dirname(target), { recursive: true });
  cpSync(join(repoRoot, from), target, { recursive: true });
}

console.log(`[desktop] 运行时已准备：${runtimeDir}`);
