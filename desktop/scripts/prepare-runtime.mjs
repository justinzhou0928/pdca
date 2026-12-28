import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Stages the production web/server runtime inside desktop/runtime:
 *   runtime/package.json + minimal production node_modules + Node executable
 *   runtime/apps/server/dist, runtime/apps/web/dist, runtime/packages/shared/dist
 *
 * The desktop app uses this folder as resources. Only the server's runtime dependencies are
 * installed: web packages are already bundled by Vite, and test/build tools must never leak
 * into the user-facing artifact.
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

const serverManifest = JSON.parse(readFileSync(join(repoRoot, "apps/server/package.json"), "utf8"));
const runtimeDependencies = Object.fromEntries(
  Object.entries(serverManifest.dependencies ?? {}).filter(([name]) => name !== "@pdca/shared"),
);
const runtimeManifest = {
  name: "pdca-desktop-runtime",
  version: serverManifest.version,
  private: true,
  type: "module",
  dependencies: runtimeDependencies,
};
writeFileSync(join(runtimeDir, "package.json"), `${JSON.stringify(runtimeManifest, null, 2)}\n`);

const manifests = [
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
console.log("[desktop] 安装服务端最小生产依赖（不包含测试工具、构建工具与前端包）…");
const command = process.platform === "win32" ? "cmd.exe" : npm;
const args = process.platform === "win32"
  ? ["/d", "/s", "/c", `${npm} install --omit=dev --no-audit --no-fund --package-lock=false`]
  : ["install", "--omit=dev", "--no-audit", "--no-fund", "--package-lock=false"];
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

// The server resolves @pdca/shared through its package exports. Stage the built workspace
// package directly; there is no reason to install it through the registry.
const sharedTarget = join(runtimeDir, "node_modules", "@pdca", "shared");
mkdirSync(sharedTarget, { recursive: true });
copyFileSync(join(repoRoot, "packages/shared/package.json"), join(sharedTarget, "package.json"));
cpSync(join(repoRoot, "packages/shared/dist"), join(sharedTarget, "dist"), { recursive: true });

if (process.platform === "win32") {
  copyFileSync(process.execPath, join(runtimeDir, "node.exe"));
}

// Runtime artifacts do not need type declarations or source maps. Removing them is safe and
// avoids shipping megabytes of developer-only content in every installer.
function removeRuntimeOnlyFiles(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) removeRuntimeOnlyFiles(path);
    else if (entry.name.endsWith(".map") || entry.name.endsWith(".d.ts")) rmSync(path, { force: true });
  }
}

removeRuntimeOnlyFiles(join(runtimeDir, "apps"));
removeRuntimeOnlyFiles(join(runtimeDir, "packages"));
removeRuntimeOnlyFiles(join(runtimeDir, "node_modules"));

const forbidden = ["vitest", "vite", "vite-node", "esbuild", "rollup", "react", "react-dom", "@tanstack", "@fullcalendar"];
const unexpected = forbidden.filter((name) => existsSync(join(runtimeDir, "node_modules", name)));
if (unexpected.length > 0) {
  console.error(`[desktop] 运行时不包含测试、构建或前端依赖，但发现：${unexpected.join(", ")}`);
  process.exit(1);
}

console.log(`[desktop] 运行时已准备：${runtimeDir}`);
