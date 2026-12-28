import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const STAMP_PATH = join(root, ".build-stamp.json");

const SOURCE_DIRS = ["packages/shared/src", "apps/server/src", "apps/web/src"];
const SOURCE_FILES = [
  "package.json",
  "package-lock.json",
  "tsconfig.base.json",
  "packages/shared/package.json",
  "packages/shared/tsconfig.json",
  "apps/server/package.json",
  "apps/server/tsconfig.json",
  "apps/server/tsconfig.build.json",
  "apps/web/package.json",
  "apps/web/tsconfig.json",
  "apps/web/vite.config.ts",
];
const DIST_DIRS = ["packages/shared/dist", "apps/server/dist", "apps/web/dist"];

function listFiles(dir) {
  const files = [];
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(path));
    else files.push(path);
  }
  return files;
}

function hashTree(entries) {
  const hash = createHash("sha256");
  const files = entries.flatMap((entry) => {
    const absolute = join(root, entry);
    return existsSync(absolute) ? listFiles(absolute) : [];
  });
  for (const file of files) {
    hash.update(relative(root, file).split("\\").join("/"));
    hash.update("\0");
    hash.update(readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex");
}

/** Hash of every input that can change shared/server/web build output. */
export function computeSourceHash() {
  const hash = createHash("sha256");
  for (const file of SOURCE_FILES) {
    hash.update(file);
    hash.update("\0");
    const path = join(root, file);
    if (existsSync(path)) hash.update(readFileSync(path));
    hash.update("\0");
  }
  for (const file of SOURCE_DIRS.flatMap((dir) => listFiles(join(root, dir)))) {
    hash.update(relative(root, file).split("\\").join("/"));
    hash.update("\0");
    hash.update(readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex");
}

/** Hash of the three production output trees that prepare-runtime copies. */
export function computeDistHash() {
  return hashTree(DIST_DIRS);
}

export function writeBuildStamp() {
  for (const dir of DIST_DIRS) {
    if (!existsSync(join(root, dir))) {
      console.error(`[build] 缺少构建产物 ${dir}，请先完成 shared/server/web 构建`);
      process.exit(1);
    }
  }
  const stamp = {
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    node: process.versions.node,
    sourceHash: computeSourceHash(),
    distHash: computeDistHash(),
  };
  writeFileSync(STAMP_PATH, `${JSON.stringify(stamp, null, 2)}\n`);
  console.log(
    `[build] 已写入构建戳（输入 ${stamp.sourceHash.slice(0, 12)}，产物 ${stamp.distHash.slice(0, 12)}）`,
  );
  return stamp;
}

/** Verify dist is newer than sources: a stale or hand-edited build fails closed. */
export function verifyBuildStamp() {
  if (!existsSync(STAMP_PATH)) {
    return {
      ok: false,
      reason: "缺少 .build-stamp.json，请在仓库根目录运行 npm run build 后再准备运行时",
    };
  }
  let stamp;
  try {
    stamp = JSON.parse(readFileSync(STAMP_PATH, "utf8"));
  } catch {
    return { ok: false, reason: ".build-stamp.json 无法解析，请重新运行 npm run build" };
  }
  if (stamp.sourceHash !== computeSourceHash()) {
    return { ok: false, reason: "构建输入已变化，dist 可能过期；请重新运行 npm run build" };
  }
  if (stamp.distHash !== computeDistHash()) {
    return { ok: false, reason: "dist 内容与构建戳不一致；请重新运行 npm run build" };
  }
  return { ok: true, stamp };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== "write") {
    console.error("usage: node scripts/build-stamp.mjs write");
    process.exit(1);
  }
  writeBuildStamp();
}
