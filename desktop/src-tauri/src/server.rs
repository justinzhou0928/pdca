use crate::{
    config::{random_hex, DesktopConfig},
    handshake::{check_health, clear_handshake, handshake_path, parse_handshake, Handshake},
    logging::{append_log, spawn_log_pump},
};
use std::{
    env,
    fs,
    io::ErrorKind,
    path::Path,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};
use tauri::AppHandle;
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const STARTUP_TIMEOUT: Duration = Duration::from_secs(35);
const STARTUP_POLL_INTERVAL: Duration = Duration::from_millis(150);

pub struct DesktopServer {
    pub port: u16,
    pub token: String,
    child: Mutex<Child>,
    stdin: Mutex<Option<ChildStdin>>,
    stopping: AtomicBool,
    log_dir: std::path::PathBuf,
}

impl DesktopServer {
    pub fn base_url(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    /// EOF on stdin asks the TypeScript server to close HTTP/PGlite gracefully. If it
    /// does not exit in time, terminate it rather than leaving an orphaned process behind.
    pub fn stop(&self) {
        if self.stopping.swap(true, Ordering::SeqCst) {
            return;
        }
        let _ = self.stdin.lock().ok().and_then(|mut stdin| stdin.take());
        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            let exited = self
                .child
                .lock()
                .ok()
                .and_then(|mut child| child.try_wait().ok())
                .flatten()
                .is_some();
            if exited {
                return;
            }
            if Instant::now() >= deadline {
                if let Ok(mut child) = self.child.lock() {
                    let _ = child.kill();
                    let _ = child.wait();
                }
                return;
            }
            thread::sleep(Duration::from_millis(100));
        }
    }

    pub fn monitor(self: &Arc<Self>, app: AppHandle) {
        let server = Arc::clone(self);
        thread::spawn(move || loop {
            thread::sleep(Duration::from_secs(1));
            let status = server
                .child
                .lock()
                .ok()
                .and_then(|mut child| child.try_wait().ok())
                .flatten();
            let Some(status) = status else {
                continue;
            };
            if !server.stopping.swap(true, Ordering::SeqCst) {
                let message = format!(
                    "本地服务异常退出（{status}）。\n日志：{}",
                    server.log_dir.join("server.log").display()
                );
                append_log(&server.log_dir, "desktop.log", &message);
                app.dialog()
                    .message(message)
                    .title("PDCA 本地服务已退出")
                    .kind(MessageDialogKind::Error)
                    .blocking_show();
                app.exit(1);
            }
            break;
        });
    }
}

/// Waits for the Node child to (1) listen and atomically publish this launch's handshake,
/// then (2) answer `/api/health?challenge=...` with the HMAC proof derived from the
/// per-launch bootstrap token. A plain 200 response without a matching proof is not ready.
fn wait_for_ready(
    child: &mut Child,
    handshake_file: &Path,
    challenge: &str,
    token: &str,
    timeout: Duration,
) -> Result<u16, String> {
    let deadline = Instant::now() + timeout;
    let mut handshake: Option<Handshake> = None;
    let mut last_reason = "等待本地服务写入握手文件超时".to_string();
    while Instant::now() < deadline {
        if let Ok(Some(status)) = child.try_wait() {
            return Err(format!("本地服务在就绪前退出：{status}"));
        }
        if handshake.is_none() {
            match fs::read_to_string(handshake_file) {
                Ok(text) => match parse_handshake(&text, challenge, child.id()) {
                    Ok(parsed) => handshake = Some(parsed),
                    Err(reason) => last_reason = format!("握手校验失败：{reason}"),
                },
                Err(error) if error.kind() == ErrorKind::NotFound => {
                    last_reason = "等待本地服务写入握手文件超时".to_string();
                }
                Err(error) => last_reason = format!("无法读取握手文件：{error}"),
            }
        }
        if let Some(parsed) = &handshake {
            match check_health(parsed.port, challenge, token) {
                Ok(()) => return Ok(parsed.port),
                Err(reason) => last_reason = format!("健康证明校验未通过：{reason}"),
            }
        }
        thread::sleep(STARTUP_POLL_INTERVAL);
    }
    Err(last_reason)
}

pub fn start_server(
    runtime_dir: &Path,
    data_dir: &Path,
    log_dir: &Path,
    config: &DesktopConfig,
) -> Result<Arc<DesktopServer>, String> {
    let node = runtime_dir.join("node.exe");
    let entry = runtime_dir
        .join("apps")
        .join("server")
        .join("dist")
        .join("index.js");
    let web_dir = runtime_dir.join("apps").join("web").join("dist");
    if !node.is_file() || !entry.is_file() {
        return Err(format!(
            "内置 Node 服务不完整：{}\n请先运行 npm run prepare:runtime",
            runtime_dir.display()
        ));
    }

    fs::create_dir_all(log_dir).map_err(|error| format!("无法创建日志目录：{error}"))?;
    // The port is chosen by the OS (PORT=0) and reported through an authenticated handshake.
    // Remove any handshake from a previous launch before spawning the new child.
    let handshake_file = handshake_path(data_dir);
    clear_handshake(&handshake_file)?;
    let token = random_hex(32);
    let challenge = random_hex(32);

    let mut command = Command::new(&node);
    command
        .arg(&entry)
        .current_dir(runtime_dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env_remove("NODE_OPTIONS")
        // The actual port only exists after Node listens, so the shell cannot provide an
        // origin-qualified URL up front. Clear any inherited value; the Node desktop
        // bootstrap falls back to its built-in loopback default.
        .env_remove("BETTER_AUTH_URL")
        .env("NODE_ENV", "production")
        .env("DATABASE_URL", "")
        .env("HOST", "127.0.0.1")
        .env("PORT", "0")
        .env("PDCA_DATA_DIR", data_dir.join("pglite"))
        .env("PDCA_WEB_DIR", &web_dir)
        .env("PDCA_DESKTOP", "1")
        .env("PDCA_DESKTOP_BOOTSTRAP_TOKEN", &token)
        .env("PDCA_DESKTOP_HANDSHAKE_FILE", &handshake_file)
        .env("PDCA_DESKTOP_HEALTH_CHALLENGE", &challenge)
        .env("PDCA_DESKTOP_EMAIL", config.email.trim())
        .env("BETTER_AUTH_SECRET", config.auth_secret.trim())
        .env(
            "TZ",
            env::var("TZ").unwrap_or_else(|_| "Asia/Shanghai".to_string()),
        );
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);

    let mut child = command
        .spawn()
        .map_err(|error| format!("无法启动内置 Node 服务：{error}"))?;
    let log_lock = Arc::new(Mutex::new(()));
    if let Some(stdout) = child.stdout.take() {
        spawn_log_pump(
            stdout,
            log_dir.to_path_buf(),
            "server.log",
            Arc::clone(&log_lock),
        );
    }
    if let Some(stderr) = child.stderr.take() {
        spawn_log_pump(
            stderr,
            log_dir.to_path_buf(),
            "server.log",
            Arc::clone(&log_lock),
        );
    }
    let stdin = child.stdin.take();
    match wait_for_ready(
        &mut child,
        &handshake_file,
        &challenge,
        &token,
        STARTUP_TIMEOUT,
    ) {
        Ok(port) => Ok(Arc::new(DesktopServer {
            port,
            token,
            child: Mutex::new(child),
            stdin: Mutex::new(stdin),
            stopping: AtomicBool::new(false),
            log_dir: log_dir.to_path_buf(),
        })),
        Err(error) => {
            let _ = child.kill();
            let _ = child.wait();
            Err(format!(
                "本地服务握手或健康校验失败：{error}\n日志：{}",
                log_dir.join("server.log").display()
            ))
        }
    }
}
