import { spawn } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const runtimeDir = join(desktopDir, "runtime");
const nodeExe = join(runtimeDir, "node.exe");
if (!existsSync(nodeExe))
  throw new Error("runtime/node.exe is missing; run npm run prepare:runtime");
if (!existsSync(join(runtimeDir, "apps/server/dist/index.js")))
  throw new Error("server build is missing");
const manifestPath = join(runtimeDir, "runtime-manifest.json");
if (!existsSync(manifestPath))
  throw new Error("runtime/runtime-manifest.json is missing; run npm run prepare:runtime");
const runtimeManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const pinnedNode = readFileSync(join(desktopDir, "..", ".node-version"), "utf8").trim();
if (runtimeManifest.node?.required !== pinnedNode) {
  throw new Error(
    `runtime was prepared for Node ${runtimeManifest.node?.required}, expected ${pinnedNode}`,
  );
}
if (
  runtimeManifest.node?.exactMatch !== true &&
  process.env.PDCA_DESKTOP_ALLOW_NODE_MISMATCH !== "1"
) {
  throw new Error(
    "runtime Node does not match .node-version; refusing to smoke-test an unapproved runtime",
  );
}
const nodeDigest = createHash("sha256").update(readFileSync(nodeExe)).digest("hex");
if (runtimeManifest.node?.sha256 !== nodeDigest) {
  throw new Error("runtime/node.exe hash does not match runtime-manifest.json");
}

const sleep = (ms) => new Promise((resolveWait) => setTimeout(resolveWait, ms));
const token = randomBytes(32).toString("hex");
const challenge = randomBytes(32).toString("hex");
const secret = randomBytes(32).toString("hex");
const dataDir = mkdtempSync(join(tmpdir(), "pdca-runtime-smoke-"));
const handshakeFile = join(dataDir, "runtime-handshake.json");
let baseUrl = "";
let output = "";

const env = {
  ...process.env,
  NODE_ENV: "production",
  DATABASE_URL: "",
  HOST: "127.0.0.1",
  // The shell always lets the OS choose the port; the handshake reports the real one.
  PORT: "0",
  PDCA_DATA_DIR: join(dataDir, "pglite"),
  PDCA_WEB_DIR: join(runtimeDir, "apps/web/dist"),
  PDCA_DESKTOP: "1",
  PDCA_DESKTOP_BOOTSTRAP_TOKEN: token,
  PDCA_DESKTOP_HANDSHAKE_FILE: handshakeFile,
  PDCA_DESKTOP_HEALTH_CHALLENGE: challenge,
  PDCA_DESKTOP_EMAIL: "local@pdca.local",
  BETTER_AUTH_SECRET: secret,
  TZ: "Asia/Shanghai",
};
// The Tauri shell cannot know the listen port before spawning Node and does not set
// BETTER_AUTH_URL; mirror that here instead of inheriting a developer's .env value.
delete env.BETTER_AUTH_URL;

const child = spawn(nodeExe, [join(runtimeDir, "apps/server/dist/index.js")], {
  cwd: runtimeDir,
  env,
  stdio: ["pipe", "pipe", "pipe"],
});
child.stdout.on("data", (chunk) => (output += chunk));
child.stderr.on("data", (chunk) => (output += chunk));

function failEarly(message) {
  if (child.exitCode !== null) throw new Error(`${message}: ${output}`);
}

async function waitForHandshake() {
  const deadline = Date.now() + 35_000;
  let lastReason = "handshake file was never written";
  while (Date.now() < deadline) {
    failEarly("server exited before the handshake was ready");
    if (existsSync(handshakeFile)) {
      let parsed;
      try {
        parsed = JSON.parse(readFileSync(handshakeFile, "utf8"));
      } catch (error) {
        // Should not happen because Node writes atomically, but tolerate a reader race.
        lastReason = `handshake file was not valid JSON yet: ${error.message}`;
        await sleep(100);
        continue;
      }
      if (parsed.challenge !== challenge)
        throw new Error("handshake challenge does not match this launch");
      if (parsed.pid !== child.pid)
        throw new Error(`handshake pid ${parsed.pid} does not match child ${child.pid}`);
      if (!Number.isInteger(parsed.port) || parsed.port <= 0 || parsed.port > 65535) {
        throw new Error(`handshake reported an invalid port: ${parsed.port}`);
      }
      return parsed.port;
    }
    await sleep(150);
  }
  throw new Error(`server did not publish a handshake (${lastReason}): ${output}`);
}

async function waitForHealthProof() {
  const expectedProof = createHmac("sha256", token)
    .update(`pdca-health:${challenge}`)
    .digest("hex");
  const deadline = Date.now() + 35_000;
  let lastReason = "no health response";
  while (Date.now() < deadline) {
    failEarly("server exited before the health proof was ready");
    try {
      const response = await fetch(`${baseUrl}/api/health?challenge=${challenge}`, {
        signal: AbortSignal.timeout(1000),
      });
      const body = await response.json().catch(() => null);
      if (response.status === 200 && body?.proof === expectedProof) return;
      lastReason = `HTTP ${response.status} ${JSON.stringify(body)}`;
    } catch (error) {
      lastReason = error.message;
    }
    await sleep(200);
  }
  throw new Error(`health proof did not verify (${lastReason}): ${output}`);
}

async function bootstrap() {
  const response = await fetch(`${baseUrl}/api/desktop/session`, {
    method: "POST",
    headers: {
      // WebView fetches from the local page are same-origin and carry these headers.
      "x-desktop-bootstrap-token": token,
      origin: baseUrl,
      "sec-fetch-site": "same-origin",
    },
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json().catch(() => null);
  if (response.status !== 200 || body?.ok !== true) {
    throw new Error(`bootstrap failed: HTTP ${response.status} ${JSON.stringify(body)}`);
  }
  const cookies = response.headers.getSetCookie();
  if (cookies.length === 0) throw new Error("bootstrap response did not set a session cookie");
  return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

async function expectRejected() {
  const response = await fetch(`${baseUrl}/api/desktop/session`, {
    method: "POST",
    headers: {
      "x-desktop-bootstrap-token": randomBytes(32).toString("hex"),
      origin: baseUrl,
      "sec-fetch-site": "same-origin",
    },
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
  });
  if (response.status !== 404) {
    throw new Error(
      `expected 404 for an invalid bootstrap token, got ${response.status}: ${await response.text()}`,
    );
  }
}

async function readSession(cookie) {
  const response = await fetch(`${baseUrl}/api/auth/get-session`, {
    headers: { cookie, origin: baseUrl, "sec-fetch-site": "same-origin" },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status !== 200) {
    throw new Error(`session lookup failed: HTTP ${response.status} ${await response.text()}`);
  }
  return response.json();
}

try {
  const port = await waitForHandshake();
  baseUrl = `http://127.0.0.1:${port}`;
  await waitForHealthProof();

  const plainHealth = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(5000) });
  const plainHealthBody = await plainHealth.json();
  if (!plainHealth.ok) throw new Error(`plain health check failed: HTTP ${plainHealth.status}`);
  if ("proof" in plainHealthBody) throw new Error("plain /api/health must not expose a proof");

  const runtimeStatus = await (await fetch(`${baseUrl}/api/setup/status`)).json();
  if (runtimeStatus.setupRequired !== false || runtimeStatus.desktop !== true) {
    throw new Error(
      `desktop runtime status was not reported correctly: ${JSON.stringify(runtimeStatus)}`,
    );
  }

  await expectRejected();

  const firstCookie = await bootstrap();
  const firstSession = await readSession(firstCookie);
  if (!firstSession?.user?.email) {
    throw new Error(
      `first bootstrap did not create a usable session: ${JSON.stringify(firstSession)}`,
    );
  }
  const secondCookie = await bootstrap();
  const secondSession = await readSession(secondCookie);
  if (!secondSession?.user?.email) {
    throw new Error(
      `second bootstrap did not create a usable session: ${JSON.stringify(secondSession)}`,
    );
  }

  const page = await fetch(`${baseUrl}/today`, { signal: AbortSignal.timeout(10_000) });
  const html = await page.text();
  if (!page.ok || !html.includes("<!doctype html>")) throw new Error("web UI was not served");
  const csp = page.headers.get("content-security-policy") ?? "";
  if (
    !csp.includes("default-src 'self'") ||
    !csp.includes("object-src 'none'") ||
    !csp.includes("frame-ancestors 'none'")
  ) {
    throw new Error(`web UI is missing the strict CSP header: ${csp}`);
  }

  const exited = new Promise((resolveExit, rejectExit) => {
    child.once("exit", (code) => resolveExit(code));
    child.once("error", rejectExit);
  });
  child.stdin.end();
  const exitCode = await Promise.race([
    exited,
    new Promise((_, rejectTimeout) =>
      setTimeout(() => rejectTimeout(new Error("server did not stop after stdin closed")), 12_000),
    ),
  ]);
  if (exitCode !== 0) throw new Error(`server exited with code ${exitCode}: ${output}`);
  if (existsSync(handshakeFile)) throw new Error("handshake file was not removed on shutdown");

  console.log(
    "[desktop] runtime smoke test passed: PORT=0 handshake, health proof, wrong-token rejection, POST bootstrap, " +
      "two usable sessions, web assets with CSP, and stdin shutdown",
  );
} finally {
  if (child.exitCode === null) child.kill();
  await sleep(300);
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
