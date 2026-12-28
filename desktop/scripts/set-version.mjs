import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error("usage: node scripts/set-version.mjs <semver>");
  process.exit(1);
}

function writeJson(relative, update) {
  const path = join(desktopDir, relative);
  const value = JSON.parse(readFileSync(path, "utf8"));
  update(value);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

writeJson("package.json", (manifest) => {
  manifest.version = version;
});
writeJson("src-tauri/tauri.conf.json", (config) => {
  config.version = version;
});
writeJson("package-lock.json", (lock) => {
  lock.version = version;
  if (lock.packages?.[""]) lock.packages[""].version = version;
});

const cargoPath = join(desktopDir, "src-tauri", "Cargo.toml");
const cargo = readFileSync(cargoPath, "utf8");
const cargoVersion = /(\[package\][\s\S]*?^version\s*=\s*")[^"]+(")/m;
if (!cargoVersion.test(cargo)) throw new Error("could not find the Cargo package version");
const updatedCargo = cargo.replace(cargoVersion, `$1${version}$2`);
writeFileSync(cargoPath, updatedCargo);
console.log(`[desktop] version set to ${version}`);
