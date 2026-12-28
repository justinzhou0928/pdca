use crate::config::{append_log, random_hex, DesktopConfig};
use std::{
    env,
    fs::{self, OpenOptions},
    io::{Read, Write},
    net::{SocketAddr, TcpListener, TcpStream},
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

    pub fn bootstrap_url(&self) -> String {
        format!(
            "{}/api/desktop/session?token={}",
            self.base_url(),
            self.token
        )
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

fn free_port() -> Result<u16, String> {
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|error| format!("无法选择本地服务端口：{error}"))?;
    let port = listener
        .local_addr()
        .map_err(|error| format!("无法读取本地服务端口：{error}"))?
        .port();
    drop(listener);
    Ok(port)
}

fn health_check(port: u16) -> bool {
    let Ok(address) = format!("127.0.0.1:{port}").parse::<SocketAddr>() else {
        return false;
    };
    let Ok(mut stream) = TcpStream::connect_timeout(&address, Duration::from_millis(400)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(1000)));
    let request = format!(
        "GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
    );
    if stream.write_all(request.as_bytes()).is_err() {
        return false;
    }
    let mut response = String::new();
    if stream.read_to_string(&mut response).is_err() {
        return false;
    }
    response.starts_with("HTTP/1.1 200")
}

fn wait_for_health(child: &mut Child, port: u16, timeout: Duration) -> Result<(), String> {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if let Ok(Some(status)) = child.try_wait() {
            return Err(format!("本地服务启动时退出：{status}"));
        }
        if health_check(port) {
            return Ok(());
        }
        thread::sleep(Duration::from_millis(250));
    }
    Err("等待本地服务启动超时".to_string())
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
    let log_path = log_dir.join("server.log");
    let stdout = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log_path)
        .map_err(|error| format!("无法打开服务日志：{error}"))?;
    let stderr = stdout
        .try_clone()
        .map_err(|error| format!("无法打开服务日志：{error}"))?;

    let port = free_port()?;
    let token = random_hex(32);
    let base_url = format!("http://127.0.0.1:{port}");
    let database_dir = data_dir.join("pglite");

    let mut command = Command::new(&node);
    command
        .arg(&entry)
        .current_dir(runtime_dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::from(stdout))
        .stderr(Stdio::from(stderr))
        .env_remove("NODE_OPTIONS")
        .env("NODE_ENV", "production")
        .env("DATABASE_URL", "")
        .env("HOST", "127.0.0.1")
        .env("PORT", port.to_string())
        .env("PDCA_DATA_DIR", &database_dir)
        .env("PDCA_WEB_DIR", &web_dir)
        .env("PDCA_DESKTOP", "1")
        .env("PDCA_DESKTOP_BOOTSTRAP_TOKEN", &token)
        .env("PDCA_DESKTOP_EMAIL", config.email.trim())
        .env("BETTER_AUTH_URL", &base_url)
        .env("BETTER_AUTH_SECRET", config.auth_secret.trim())
        .env("TZ", env::var("TZ").unwrap_or_else(|_| "Asia/Shanghai".to_string()));
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);

    let mut child = command
        .spawn()
        .map_err(|error| format!("无法启动内置 Node 服务：{error}"))?;
    let stdin = child.stdin.take();
    if let Err(error) = wait_for_health(&mut child, port, Duration::from_secs(35)) {
        let _ = child.kill();
        let _ = child.wait();
        return Err(format!("{error}\n日志：{}", log_path.display()));
    }

    Ok(Arc::new(DesktopServer {
        port,
        token,
        child: Mutex::new(child),
        stdin: Mutex::new(stdin),
        stopping: AtomicBool::new(false),
        log_dir: log_dir.to_path_buf(),
    }))
}
