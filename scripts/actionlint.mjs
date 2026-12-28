import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Runs the official actionlint binary against this repository's workflows.
 * The release is pinned and verified against the upstream SHA-256 checksums file before
 * extraction. The binary is cached under .tools/ (ignored by git).
 */
export const ACTIONLINT_VERSION = "1.7.12";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cacheDir = join(root, ".tools", `actionlint-${ACTIONLINT_VERSION}`);
const baseUrl = `https://github.com/rhysd/actionlint/releases/download/v${ACTIONLINT_VERSION}`;

function assetName() {
  const platform = process.platform;
  const arch = process.arch === "x64" ? "amd64" : process.arch === "arm64" ? "arm64" : null;
  if (!arch || !["win32", "linux", "darwin"].includes(platform)) {
    throw new Error(`不支持的平台：${platform}/${process.arch}`);
  }
  if (platform === "win32" && arch !== "amd64") throw new Error("Windows 仅支持 amd64");
  return `actionlint_${ACTIONLINT_VERSION}_${platform === "win32" ? "windows" : platform}_${arch}.${platform === "win32" ? "zip" : "tar.gz"}`;
}

async function download(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`下载失败 ${url}（HTTP ${response.status}）`);
  return Buffer.from(await response.arrayBuffer());
}

const asset = assetName();
const binaryName = process.platform === "win32" ? "actionlint.exe" : "actionlint";
const binaryPath = join(cacheDir, binaryName);

if (!existsSync(binaryPath)) {
  mkdirSync(cacheDir, { recursive: true });
  console.log(`[actionlint] 下载官方 v${ACTIONLINT_VERSION}（${asset}）…`);
  const checksums = (
    await download(`${baseUrl}/actionlint_${ACTIONLINT_VERSION}_checksums.txt`)
  ).toString("utf8");
  const expected = checksums
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/))
    .find((parts) => parts[1] === asset)?.[0];
  if (!/^[0-9a-f]{64}$/.test(expected ?? "")) throw new Error(`未找到 ${asset} 的官方校验和`);
  const archive = await download(`${baseUrl}/${asset}`);
  const actual = createHash("sha256").update(archive).digest("hex");
  if (actual !== expected) throw new Error(`${asset} 校验和不匹配：${actual} != ${expected}`);
  const archivePath = join(cacheDir, asset);
  writeFileSync(archivePath, archive);
  execFileSync("tar", ["-xf", archivePath, "-C", cacheDir], { stdio: "inherit" });
  rmSync(archivePath, { force: true });
  if (!existsSync(binaryPath)) throw new Error(`解压后未找到 ${binaryPath}`);
}

console.log(`[actionlint] 运行 v${ACTIONLINT_VERSION}`);
try {
  execFileSync(binaryPath, process.argv.slice(2), { cwd: root, stdio: "inherit" });
} catch (error) {
  process.exit(error.status ?? 1);
}
