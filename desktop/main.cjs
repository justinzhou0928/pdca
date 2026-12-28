const { app, BrowserWindow, Menu, dialog, session, shell, safeStorage } = require("electron");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

// Keep local data in a predictable folder (or an override for automated tests).
const dataOverride = process.env.PDCA_DESKTOP_DATA_DIR;
const userDataDir = dataOverride ? path.resolve(dataOverride) : path.join(app.getPath("appData"), "PDCA");
fs.mkdirSync(userDataDir, { recursive: true });
app.setPath("userData", userDataDir);

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const configPath = path.join(userDataDir, "desktop-config.json");
const dbDir = path.join(userDataDir, "pglite");
const logDir = path.join(userDataDir, "logs");
const desktopLog = path.join(logDir, "desktop.log");
fs.mkdirSync(logDir, { recursive: true });

let mainWindow = null;
let serverProcess = null;
let baseUrl = null;
let runtimeDir = null;
let stopping = false;
let stopPromise = null;
let quitting = false;
let serverLog = null;
let localConfig = null;
let reauthInFlight = false;

function writeLog(line) {
  try {
    fs.appendFileSync(desktopLog, `${new Date().toISOString()} ${line}\n`);
  } catch {
    // Logging is best-effort only.
  }
}

/**
 * The local account password is derived from the per-install random authSecret.
 * Keeping only the secret in desktop-config.json means backups stay portable across
 * Windows machines/users (DPAPI-encrypted values would not decrypt elsewhere), while
 * no plaintext password is stored on disk.
 */
function deriveLocalPassword(authSecret) {
  return crypto.createHmac("sha256", authSecret).update("pdca-local-account-v1").digest("base64url").slice(0, 32);
}

function loadOrCreateConfig() {
  let saved = null;
  try {
    saved = JSON.parse(fs.readFileSync(configPath, "utf8"));
  } catch {
    saved = null;
  }
  if (saved?.email && saved.authSecret) {
    let password = null;
    if (saved.password) password = saved.password;
    else if (saved.passwordEncrypted && safeStorage.isEncryptionAvailable()) {
      try {
        password = safeStorage.decryptString(Buffer.from(saved.passwordEncrypted, "base64"));
      } catch {
        password = null;
      }
    }
    // Legacy (pre-release) configs may still contain password/passwordEncrypted.
    if (!password) password = deriveLocalPassword(saved.authSecret);
    return { email: saved.email, password, authSecret: saved.authSecret };
  }
  const config = {
    email: "local@pdca.local",
    authSecret: crypto.randomBytes(32).toString("hex"),
  };
  config.password = deriveLocalPassword(config.authSecret);
  saveConfig(config);
  return config;
}

function saveConfig(config) {
  const saved = { email: config.email, authSecret: config.authSecret };
  fs.writeFileSync(configPath, JSON.stringify(saved, null, 2), { mode: 0o600 });
}

function resolveRuntime() {
  return app.isPackaged ? path.join(process.resourcesPath, "runtime") : path.join(__dirname, "runtime");
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

function startServer(port, config) {
  const entry = path.join(runtimeDir, "apps", "server", "dist", "index.js");
  if (!fs.existsSync(entry)) {
    throw new Error(`找不到内置服务：${entry}\n请先在桌面目录运行 npm run prepare:runtime，并先构建仓库。`);
  }
  serverLog = fs.createWriteStream(path.join(logDir, "server.log"), { flags: "a" });
  const child = spawn(process.execPath, [entry], {
    cwd: runtimeDir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      DATABASE_URL: "",
      HOST: "127.0.0.1",
      PORT: String(port),
      PDCA_DATA_DIR: dbDir,
      PDCA_WEB_DIR: path.join(runtimeDir, "apps", "web", "dist"),
      PDCA_DESKTOP: "1",
      BETTER_AUTH_URL: `http://127.0.0.1:${port}`,
      BETTER_AUTH_SECRET: config.authSecret,
      TZ: process.env.TZ || "Asia/Shanghai",
    },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    windowsHide: true,
  });
  child.stdout.on("data", (chunk) => serverLog?.write(chunk));
  child.stderr.on("data", (chunk) => serverLog?.write(chunk));
  child.on("exit", (code, signal) => {
    writeLog(`server exited code=${code} signal=${signal}`);
    if (!stopping) {
      dialog.showErrorBox(
        "PDCA 本地服务已退出",
        `本地服务异常退出（${code ?? signal ?? "unknown"}）。\n日志：${path.join(logDir, "server.log")}`,
      );
      app.quit();
    }
  });
  return child;
}

async function waitForHealth(child, timeoutMs = 35_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`本地服务启动失败，请查看日志：${path.join(logDir, "server.log")}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`等待本地服务启动超时，请查看日志：${path.join(logDir, "server.log")}`);
}

async function authenticateLocal(config) {
  const headers = { "content-type": "application/json", origin: baseUrl };
  let response = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email: config.email, password: config.password }),
  });
  if (!response.ok) {
    response = await fetch(`${baseUrl}/api/auth/sign-up/email`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "本地用户", email: config.email, password: config.password }),
    });
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`本地账号登录失败（${response.status}）。${text.slice(0, 200)}\n数据目录：${userDataDir}`);
  }
  const cookies = response.headers.getSetCookie();
  if (cookies.length === 0) throw new Error("本地登录没有返回会话 cookie。");
  for (const raw of cookies) {
    const [nameValue, ...attributes] = raw.split(";").map((part) => part.trim());
    const separator = nameValue.indexOf("=");
    if (separator <= 0) continue;
    const cookie = {
      url: baseUrl,
      name: nameValue.slice(0, separator),
      value: nameValue.slice(separator + 1),
      path: "/",
      httpOnly: true,
      sameSite: "lax",
    };
    const maxAge = attributes.find((part) => part.toLowerCase().startsWith("max-age="));
    if (maxAge) {
      const seconds = Number(maxAge.split("=")[1]);
      if (Number.isFinite(seconds)) cookie.expirationDate = Math.floor(Date.now() / 1000) + seconds;
    }
    await session.defaultSession.cookies.set(cookie);
  }
}

function showAbout() {
  void dialog.showMessageBox({
    type: "info",
    title: "关于 PDCA 工作台",
    message: "PDCA 工作台 · 离线桌面版",
    detail: `版本 ${app.getVersion()}\n\n界面、服务端与数据全部在本机运行，不需要联网。\n数据目录：${userDataDir}`,
    buttons: ["好"],
  });
}

function buildMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "PDCA",
        submenu: [
          { label: "关于 PDCA 工作台", click: showAbout },
          { type: "separator" },
          { label: "退出", role: "quit" },
        ],
      },
      {
        label: "数据",
        submenu: [
          { label: "打开数据目录", click: () => void shell.openPath(userDataDir) },
          { label: "打开日志目录", click: () => void shell.openPath(logDir) },
          { type: "separator" },
          {
            label: "备份说明…",
            click: () =>
              void dialog.showMessageBox({
                type: "info",
                title: "备份本地数据",
                message: "备份与恢复",
                detail: `退出 PDCA 后，复制下面的完整数据目录即可完成备份：\n\n${dbDir}\n\n恢复时先退出应用，再用备份替换该目录后重新打开。`,
                buttons: ["好"],
              }),
          },
        ],
      },
      {
        label: "视图",
        submenu: [
          { role: "reload", label: "刷新" },
          { role: "togglefullscreen", label: "切换全屏" },
          { type: "separator" },
          { role: "resetZoom", label: "实际大小" },
          { role: "zoomIn", label: "放大" },
          { role: "zoomOut", label: "缩小" },
        ],
      },
    ]),
  );
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    title: "PDCA 工作台",
    backgroundColor: "#f2f4fb",
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (baseUrl && !url.startsWith(baseUrl)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    }
  });
  const recover = (_event, url) => void recoverDesktopLogin(url);
  mainWindow.webContents.on("did-navigate", recover);
  mainWindow.webContents.on("did-navigate-in-page", recover);
  void mainWindow.loadURL(baseUrl);
}

/** Session expiry (or any accidental navigation) must never strand the user on the login page. */
async function recoverDesktopLogin(url) {
  if (quitting || !baseUrl || !localConfig || reauthInFlight) return;
  let pathname = "";
  try {
    pathname = new URL(url).pathname;
  } catch {
    return;
  }
  if (!pathname.startsWith("/login")) return;
  reauthInFlight = true;
  try {
    writeLog(`login page detected (${pathname}); restoring local session`);
    await authenticateLocal(localConfig);
    await mainWindow?.loadURL(`${baseUrl}/today`);
  } catch (error) {
    writeLog(`auto re-login failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    reauthInFlight = false;
  }
}

async function boot() {
  runtimeDir = resolveRuntime();
  const config = loadOrCreateConfig();
  localConfig = config;
  const port = await findFreePort();
  baseUrl = `http://127.0.0.1:${port}`;
  writeLog(`starting local server on ${baseUrl}`);
  serverProcess = startServer(port, config);
  await waitForHealth(serverProcess);
  await authenticateLocal(config);
  buildMenu();
  createWindow();
}

function stopServer() {
  if (!serverProcess || stopPromise) return stopPromise ?? Promise.resolve();
  stopPromise = new Promise((resolve) => {
    const child = serverProcess;
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    child.once("exit", finish);
    try {
      if (child.connected) child.send({ type: "shutdown" });
    } catch {
      // Fall through to the timeout/kill path.
    }
    setTimeout(() => {
      try {
        child.kill();
      } catch {
        // Process already gone.
      }
      finish();
    }, 5000).unref?.();
  });
  return stopPromise;
}

app.on("second-instance", () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

app.on("before-quit", (event) => {
  if (quitting) return;
  quitting = true;
  stopping = true;
  if (!serverProcess) return;
  event.preventDefault();
  void stopServer().finally(() => {
    try {
      serverLog?.end();
    } catch {
      // Ignore log stream close errors during shutdown.
    }
    app.quit();
  });
});

app.on("window-all-closed", () => {
  app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && baseUrl) createWindow();
});

app
  .whenReady()
  .then(boot)
  .catch((error) => {
    writeLog(`startup failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    dialog.showErrorBox(
      "PDCA 启动失败",
      `${error instanceof Error ? error.message : String(error)}\n\n日志目录：${logDir}`,
    );
    app.quit();
  });
