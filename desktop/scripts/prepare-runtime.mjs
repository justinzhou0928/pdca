import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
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
import { verifyBuildStamp } from "../../scripts/build-stamp.mjs";

/**
 * Stages the production web/server runtime inside desktop/runtime:
 *   runtime/package.json + package-lock.json + minimal production node_modules + Node executable
 *   runtime/apps/server/dist, runtime/apps/web/dist, runtime/packages/shared/dist
 *
 * Reproducibility contract:
 *   - .build-stamp.json proves the copied dist was built from the current sources and packages.
 *   - desktop/runtime-lock.json is the committed lock for the standalone runtime manifest;
 *     `npm ci --omit=dev` installs exactly that graph (no package-lock=false installs).
 *   - The Node executable must match .node-version exactly. A local developer may opt out only
 *     with PDCA_DESKTOP_ALLOW_NODE_MISMATCH=1; release builds never set it.
 *   - runtime/runtime-manifest.json records the Node version/hash, source hash and lock hash.
 */
const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = resolve(here, "..");
const repoRoot = resolve(desktopDir, "..");
const runtimeDir = join(desktopDir, "runtime");
const lockPath = join(desktopDir, "runtime-lock.json");
const updateLock = process.argv.includes("--update-lock");

function fail(message) {
  console.error(`[desktop] ${message}`);
  process.exit(1);
}

function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function sortedObject(value) {
  return Object.fromEntries(
    Object.entries(value).sort(([left], [right]) => left.localeCompare(right)),
  );
}

const pinnedNode = readFileSync(join(repoRoot, ".node-version"), "utf8").trim();
// Build tooling normally runs on the same pinned Node. A separately verified executable
// (for example a downloaded Node 22 on a machine with Node 26) can be supplied explicitly;
// its version and hash are still checked and recorded below.
const nodeBinary = process.env.PDCA_DESKTOP_NODE_BIN || process.execPath;
if (!existsSync(nodeBinary)) fail(`PDCA_DESKTOP_NODE_BIN 不存在：${nodeBinary}`);
const nodeVersion = execFileSync(nodeBinary, ["-p", "process.versions.node"], {
  encoding: "utf8",
}).trim();
const allowMismatch = process.env.PDCA_DESKTOP_ALLOW_NODE_MISMATCH === "1";
if (nodeVersion !== pinnedNode) {
  if (!allowMismatch) {
    fail(
      `Node ${nodeVersion} 与 .node-version 固定的 ${pinnedNode} 不一致；` +
        "请使用固定版本（nvm/fnm/volta 或 CI 的 setup-node）。仅本地开发可用 PDCA_DESKTOP_ALLOW_NODE_MISMATCH=1 跳过。",
    );
  }
  console.warn(`[desktop] 警告：本地开发使用 Node ${nodeVersion}，发布要求的 ${pinnedNode} 未满足`);
}

const stampCheck = verifyBuildStamp();
if (!stampCheck.ok) fail(`${stampCheck.reason}`);
console.log(`[desktop] 构建戳校验通过（源码 ${stampCheck.stamp.sourceHash.slice(0, 12)}）`);

const serverManifest = JSON.parse(readFileSync(join(repoRoot, "apps/server/package.json"), "utf8"));
const runtimeDependencies = sortedObject(
  Object.fromEntries(
    Object.entries(serverManifest.dependencies ?? {}).filter(([name]) => name !== "@pdca/shared"),
  ),
);
const runtimeManifest = {
  name: "pdca-desktop-runtime",
  version: serverManifest.version,
  private: true,
  type: "module",
  dependencies: runtimeDependencies,
};

rmSync(runtimeDir, { recursive: true, force: true });
mkdirSync(runtimeDir, { recursive: true });
writeFileSync(join(runtimeDir, "package.json"), `${JSON.stringify(runtimeManifest, null, 2)}\n`);

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
function runNpm(args) {
  const command = process.platform === "win32" ? "cmd.exe" : npm;
  const commandArgs =
    process.platform === "win32" ? ["/d", "/s", "/c", `${npm} ${args.join(" ")}`] : args;
  execFileSync(command, commandArgs, { cwd: runtimeDir, stdio: "inherit" });
}

if (updateLock) {
  console.log("[desktop] 重新生成 runtime-lock.json（仅当服务端依赖变化时使用）…");
  runNpm(["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"]);
  copyFileSync(join(runtimeDir, "package-lock.json"), lockPath);
  console.log(`[desktop] 已写入 ${lockPath}`);
}

if (!existsSync(lockPath)) {
  fail(
    "缺少 desktop/runtime-lock.json；请运行 node desktop/scripts/prepare-runtime.mjs --update-lock 生成并提交",
  );
}
let lock;
try {
  lock = JSON.parse(readFileSync(lockPath, "utf8"));
} catch {
  fail("desktop/runtime-lock.json 无法解析；请使用 --update-lock 重新生成");
}
const lockedRoot = sortedObject(lock.packages?.[""]?.dependencies ?? {});
if (JSON.stringify(lockedRoot) !== JSON.stringify(runtimeDependencies)) {
  fail(
    "desktop/runtime-lock.json 与 apps/server/package.json 的生产依赖不一致；" +
      "请运行 node desktop/scripts/prepare-runtime.mjs --update-lock 并提交新锁文件",
  );
}
copyFileSync(lockPath, join(runtimeDir, "package-lock.json"));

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

console.log("[desktop] 按 runtime-lock.json 安装服务端最小生产依赖（npm ci --omit=dev）…");
runNpm(["ci", "--omit=dev", "--no-audit", "--no-fund"]);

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
  copyFileSync(nodeBinary, join(runtimeDir, "node.exe"));
}

// Runtime artifacts do not need type declarations or source maps. Removing them is safe and
// avoids shipping megabytes of developer-only content in every installer.
function removeRuntimeOnlyFiles(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) removeRuntimeOnlyFiles(path);
    else if (entry.name.endsWith(".map") || entry.name.endsWith(".d.ts"))
      rmSync(path, { force: true });
  }
}

removeRuntimeOnlyFiles(join(runtimeDir, "apps"));
removeRuntimeOnlyFiles(join(runtimeDir, "packages"));
removeRuntimeOnlyFiles(join(runtimeDir, "node_modules"));

const forbidden = [
  "vitest",
  "vite",
  "vite-node",
  "esbuild",
  "rollup",
  "react",
  "react-dom",
  "@tanstack",
  "@fullcalendar",
];
const unexpected = forbidden.filter((name) => existsSync(join(runtimeDir, "node_modules", name)));
if (unexpected.length > 0) {
  fail(`运行时不包含测试、构建或前端依赖，但发现：${unexpected.join(", ")}`);
}

const executable = process.platform === "win32" ? join(runtimeDir, "node.exe") : null;
writeFileSync(
  join(runtimeDir, "runtime-manifest.json"),
  `${JSON.stringify(
    {
      schemaVersion: 1,
      builtAt: new Date().toISOString(),
      version: runtimeManifest.version,
      sourceHash: stampCheck.stamp.sourceHash,
      distHash: stampCheck.stamp.distHash,
      lockSha256: sha256File(lockPath),
      node: {
        required: pinnedNode,
        actual: nodeVersion,
        exactMatch: nodeVersion === pinnedNode,
        executable: executable ? "node.exe" : process.execPath,
        sha256: executable ? sha256File(executable) : null,
      },
    },
    null,
    2,
  )}\n`,
);

console.log(`[desktop] 运行时已准备：${runtimeDir}`);
