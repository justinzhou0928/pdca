import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const runtimeDir = join(desktopDir, "runtime");
const nodeExe = join(runtimeDir, "node.exe");
if (!existsSync(nodeExe)) throw new Error("runtime/node.exe is missing; run npm run prepare:runtime");
if (!existsSync(join(runtimeDir, "apps/server/dist/index.js"))) throw new Error("server build is missing");

const freePort = () =>
  new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolvePort(typeof address === "object" && address ? address.port : 0));
    });
  });

const port = await freePort();
const token = randomBytes(32).toString("hex");
const secret = randomBytes(32).toString("hex");
const dataDir = mkdtempSync(join(tmpdir(), "pdca-runtime-smoke-"));
const baseUrl = `http://127.0.0.1:${port}`;
let output = "";

const child = spawn(nodeExe, [join(runtimeDir, "apps/server/dist/index.js")], {
  cwd: runtimeDir,
  env: {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: "",
    HOST: "127.0.0.1",
    PORT: String(port),
    PDCA_DATA_DIR: dataDir,
    PDCA_WEB_DIR: join(runtimeDir, "apps/web/dist"),
    PDCA_DESKTOP: "1",
    PDCA_DESKTOP_BOOTSTRAP_TOKEN: token,
    PDCA_DESKTOP_EMAIL: "local@pdca.local",
    BETTER_AUTH_URL: baseUrl,
    BETTER_AUTH_SECRET: secret,
    TZ: "Asia/Shanghai",
  },
  stdio: ["pipe", "pipe", "pipe"],
});
child.stdout.on("data", (chunk) => (output += chunk));
child.stderr.on("data", (chunk) => (output += chunk));

async function waitForHealth() {
  const deadline = Date.now() + 35_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited early: ${output}`);
    try {
      const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch {
      // Still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`server did not become healthy: ${output}`);
}

async function bootstrap() {
  const response = await fetch(`${baseUrl}/api/desktop/session?token=${token}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status !== 302 || response.headers.get("location") !== "/today") {
    throw new Error(`bootstrap failed: HTTP ${response.status} ${await response.text()}`);
  }
  const cookies = response.headers.getSetCookie();
  if (cookies.length === 0) throw new Error("bootstrap response did not set a session cookie");
  return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

async function expectRejected(path) {
  const response = await fetch(`${baseUrl}${path}`, { redirect: "manual", signal: AbortSignal.timeout(5000) });
  if (response.status !== 404) throw new Error(`expected 404 for ${path}, got ${response.status}`);
}

try {
  await waitForHealth();
  const runtimeStatus = await (await fetch(`${baseUrl}/api/setup/status`)).json();
  if (runtimeStatus.setupRequired !== false || runtimeStatus.desktop !== true) {
    throw new Error(`desktop runtime status was not reported correctly: ${JSON.stringify(runtimeStatus)}`);
  }
  await expectRejected("/api/desktop/session?token=wrong");
  const cookie = await bootstrap();
  const session = await (await fetch(`${baseUrl}/api/auth/get-session`, { headers: { cookie } })).json();
  if (!session?.user?.email) throw new Error(`bootstrap did not create a usable session: ${JSON.stringify(session)}`);
  await bootstrap();
  const page = await fetch(`${baseUrl}/today`);
  if (!page.ok || !(await page.text()).includes("<!doctype html>")) throw new Error("web UI was not served");

  const exited = new Promise((resolveExit, rejectExit) => {
    child.once("exit", (code) => resolveExit(code));
    child.once("error", rejectExit);
  });
  child.stdin.end();
  const exitCode = await Promise.race([
    exited,
    new Promise((_, rejectTimeout) => setTimeout(() => rejectTimeout(new Error("server did not stop after stdin closed")), 12_000)),
  ]);
  if (exitCode !== 0) throw new Error(`server exited with code ${exitCode}: ${output}`);
  console.log("[desktop] runtime smoke test passed: health, desktop session, web assets and stdin shutdown");
} finally {
  if (child.exitCode === null) child.kill();
  await new Promise((resolveExit) => setTimeout(resolveExit, 300));
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
