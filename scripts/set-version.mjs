import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const requested = process.argv[2];
const checkOnly = requested === "--check";
const semanticVersion = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

if (!checkOnly && (!requested || !semanticVersion.test(requested))) {
  console.error("usage: node scripts/set-version.mjs <semver> | --check");
  process.exit(1);
}

const jsonFiles = [
  "package.json",
  "package-lock.json",
  "apps/server/package.json",
  "apps/web/package.json",
  "packages/shared/package.json",
  "desktop/package.json",
  "desktop/package-lock.json",
  "desktop/src-tauri/tauri.conf.json",
];
const version = checkOnly
  ? JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version
  : requested;
const observed = [];

function track(relative, actual) {
  observed.push({ relative, actual });
}

function updateJson(relative) {
  const path = join(root, relative);
  const document = JSON.parse(readFileSync(path, "utf8"));
  track(relative, document.version);
  if (checkOnly) return;
  document.version = version;
  if (relative === "package-lock.json") {
    if (document.packages?.[""]) document.packages[""].version = version;
    for (const workspace of ["apps/server", "apps/web", "packages/shared"]) {
      if (document.packages?.[workspace]) document.packages[workspace].version = version;
    }
  }
  if (relative === "desktop/package-lock.json") {
    if (document.packages?.[""]) document.packages[""].version = version;
  }
  writeFileSync(path, `${JSON.stringify(document, null, 2)}\n`);
}

for (const relative of jsonFiles) updateJson(relative);

const cargoTomlPath = join(root, "desktop/src-tauri/Cargo.toml");
const cargoToml = readFileSync(cargoTomlPath, "utf8");
const cargoVersion = /(\[package\][\s\S]*?^version\s*=\s*")([^"]+)(")/m.exec(cargoToml);
if (!cargoVersion) throw new Error("could not find the Cargo package version");
track("desktop/src-tauri/Cargo.toml", cargoVersion[2]);
if (!checkOnly) {
  writeFileSync(
    cargoTomlPath,
    cargoToml.replace(cargoVersion[0], `${cargoVersion[1]}${version}${cargoVersion[3]}`),
  );
}

const cargoLockPath = join(root, "desktop/src-tauri/Cargo.lock");
const cargoLock = readFileSync(cargoLockPath, "utf8");
const lockBlock = /(\[\[package\]\]\r?\nname = "pdca-desktop"\r?\nversion = ")[^"]+(")/.exec(
  cargoLock,
);
if (!lockBlock) throw new Error("could not find pdca-desktop in Cargo.lock");
track("desktop/src-tauri/Cargo.lock", /version = "([^"]+)"/.exec(lockBlock[0])?.[1]);
if (!checkOnly) {
  writeFileSync(
    cargoLockPath,
    cargoLock.replace(lockBlock[0], `${lockBlock[1]}${version}${lockBlock[2]}`),
  );
}

const readmePath = join(root, "README.md");
const readme = readFileSync(readmePath, "utf8");
const readmeBadge =
  /(https:\/\/img\.shields\.io\/badge\/version-)([^-\s]+)(-6D5DF6\?style=flat-square" alt="version )([^"]+)(")/;
const badgeMatch = readmeBadge.exec(readme);
if (!badgeMatch) throw new Error("could not find the README version badge");
track("README.md", badgeMatch[2]);
if (!checkOnly) {
  const encoded = encodeURIComponent(version).replaceAll("-", "--");
  writeFileSync(
    readmePath,
    readme.replace(
      readmeBadge,
      `${badgeMatch[1]}${encoded}${badgeMatch[3]}${version}${badgeMatch[5]}`,
    ),
  );
}

const mismatches = observed.filter((item) => item.actual !== version);
if (checkOnly) {
  if (mismatches.length > 0) {
    console.error(`版本不一致（期望 ${version}）：`);
    for (const item of mismatches) console.error(`- ${item.relative}: ${item.actual ?? "missing"}`);
    process.exit(1);
  }
  console.log(`版本一致：${version}（${observed.length} 个来源）`);
} else {
  console.log(`[version] 全部版本同步为 ${version}`);
}
