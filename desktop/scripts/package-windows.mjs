import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageJson = JSON.parse(readFileSync(join(desktopDir, "package.json"), "utf8"));
const version = packageJson.version;
const tauriConfig = JSON.parse(
  readFileSync(join(desktopDir, "src-tauri", "tauri.conf.json"), "utf8"),
);
const productName = tauriConfig.productName;
const binaryName = tauriConfig.mainBinaryName ?? productName;
const artifactPrefix = `${productName}_${version}_x64`;
const targetDir = resolve(process.argv[2] ?? join(desktopDir, "src-tauri", "target"));
const releaseDir = join(targetDir, "release");
const bundleDir = join(releaseDir, "bundle", "nsis");
const outputDir = join(desktopDir, "release");
const runtimeDir = join(desktopDir, "runtime");

if (!existsSync(join(releaseDir, `${binaryName}.exe`))) {
  throw new Error(`Tauri executable not found under ${releaseDir}`);
}
if (!existsSync(join(runtimeDir, "node.exe"))) {
  throw new Error("desktop/runtime/node.exe is missing; run npm run prepare:runtime first");
}
if (!existsSync(bundleDir)) {
  throw new Error(`NSIS bundle directory not found: ${bundleDir}`);
}

const installers = readdirSync(bundleDir)
  .filter((name) => name.toLowerCase().endsWith(".exe"))
  .map((name) => join(bundleDir, name))
  .sort((left, right) => statSync(right).mtimeMs - statSync(left).mtimeMs);
if (installers.length === 0) throw new Error(`No NSIS installer found in ${bundleDir}`);

rmSync(outputDir, { recursive: true, force: true });
execFileSync(
  "powershell.exe",
  ["-NoProfile", "-Command", `New-Item -ItemType Directory -Path '${outputDir}' -Force | Out-Null`],
  {
    stdio: "inherit",
  },
);

const installerPath = join(outputDir, `${artifactPrefix}-setup.exe`);
copyFileSync(installers[0], installerPath);

// Portable distribution: the executable plus the same runtime/resources the installer
// places beside it. Windows 10/11 must provide the WebView2 runtime.
const stagingDir = mkdtempSync(join(tmpdir(), "pdca-portable-"));
try {
  copyFileSync(join(releaseDir, `${binaryName}.exe`), join(stagingDir, `${binaryName}.exe`));
  for (const name of readdirSync(releaseDir)) {
    if (name.toLowerCase().endsWith(".dll"))
      copyFileSync(join(releaseDir, name), join(stagingDir, name));
  }
  cpSync(runtimeDir, join(stagingDir, "runtime"), { recursive: true });

  const portablePath = join(outputDir, `${artifactPrefix}-portable.zip`);
  const command = [
    "Compress-Archive",
    "-Path",
    `'${join(stagingDir, "*")}'`,
    "-DestinationPath",
    `'${portablePath}'`,
    "-CompressionLevel",
    "Optimal",
    "-Force",
  ].join(" ");
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], {
    stdio: "inherit",
  });
} finally {
  rmSync(stagingDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

for (const file of [installerPath, join(outputDir, `${artifactPrefix}-portable.zip`)]) {
  const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
  console.log(
    `[desktop] ${file}  ${(statSync(file).size / 1024 / 1024).toFixed(1)} MiB  sha256=${hash}`,
  );
}
