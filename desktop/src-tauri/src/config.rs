use rand::RngCore;
use serde::{Deserialize, Serialize};
use std::{
    env, fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone)]
pub struct DesktopPaths {
    pub data_dir: PathBuf,
    pub log_dir: PathBuf,
}

#[derive(Serialize, Deserialize)]
pub struct DesktopConfig {
    pub email: String,
    #[serde(rename = "authSecret")]
    pub auth_secret: String,
}

pub fn unix_timestamp() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}

pub fn random_hex(byte_count: usize) -> String {
    let mut bytes = vec![0_u8; byte_count];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

pub fn append_log(log_dir: &Path, file: &str, message: &str) {
    let _ = fs::create_dir_all(log_dir);
    let path = log_dir.join(file);
    if let Ok(mut output) = fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(output, "[{}] {message}", unix_timestamp());
    }
}

pub fn resolve_data_dir() -> Result<PathBuf, String> {
    let requested = env::var_os("PDCA_DESKTOP_DATA_DIR")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from);
    if let Some(path) = requested {
        return if path.is_absolute() {
            Ok(path)
        } else {
            env::current_dir()
                .map(|current| current.join(path))
                .map_err(|error| format!("无法解析桌面数据目录：{error}"))
        };
    }
    let app_data = env::var_os("APPDATA")
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "找不到 APPDATA，无法确定 PDCA 数据目录".to_string())?;
    Ok(PathBuf::from(app_data).join("PDCA"))
}

pub fn load_or_create_config(path: &Path) -> Result<DesktopConfig, String> {
    match fs::read_to_string(path) {
        Ok(text) => {
            let config: DesktopConfig = serde_json::from_str(&text)
                .map_err(|error| format!("桌面配置文件格式无效（{}）：{error}", path.display()))?;
            if config.email.trim().is_empty() || config.auth_secret.trim().is_empty() {
                return Err(format!("桌面配置文件缺少邮箱或密钥：{}", path.display()));
            }
            Ok(config)
        }
        Err(error) if error.kind() == ErrorKind::NotFound => {
            // A data directory without its config means the derived local password is gone.
            // Never overwrite that situation with a new generated secret.
            let data_dir = path.parent().unwrap_or_else(|| Path::new("."));
            if data_dir.join("pglite").join("PG_VERSION").is_file() {
                return Err(format!(
                    "检测到已有本地数据库但缺少桌面配置：{}\n请从备份恢复 desktop-config.json；为避免覆盖旧账号密钥，应用不会自动生成新配置。",
                    path.display()
                ));
            }
            let config = DesktopConfig {
                email: "local@pdca.local".to_string(),
                auth_secret: random_hex(32),
            };
            save_config(path, &config)?;
            Ok(config)
        }
        Err(error) => Err(format!("无法读取桌面配置文件 {}：{error}", path.display())),
    }
}

fn save_config(path: &Path, config: &DesktopConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("无法创建数据目录：{error}"))?;
    }
    let text = serde_json::to_string_pretty(config).map_err(|error| error.to_string())?;
    fs::write(path, format!("{text}\n")).map_err(|error| format!("无法保存桌面配置：{error}"))
}

pub fn resolve_runtime_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if let Some(path) = env::var_os("PDCA_DESKTOP_RUNTIME_DIR").filter(|value| !value.is_empty()) {
        return Ok(dunce::simplified(&PathBuf::from(path)).to_path_buf());
    }

    let resource_dir = app
        .path()
        .resource_dir()
        .map_err(|error| format!("无法定位应用资源目录：{error}"))?;
    // Tauri can return a Windows verbatim path (\\?\E:\...). Node 22 rejects that form
    // when resolving the server entry point, while Node 26 happens to tolerate it.
    let resource_runtime = dunce::simplified(&resource_dir).join("runtime");
    if resource_runtime.join("node.exe").is_file() {
        return Ok(resource_runtime);
    }

    // tauri dev runs the executable from src-tauri/target/debug; resources may not be copied.
    let development_runtime = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("runtime");
    if development_runtime.join("node.exe").is_file() {
        return Ok(development_runtime);
    }

    Err(format!(
        "找不到内置 Node 运行时：{}（请先运行 npm run prepare:runtime）",
        resource_runtime.display()
    ))
}

#[cfg(test)]
mod tests {
    use super::{load_or_create_config, random_hex};
    use std::fs;

    fn temporary_directory() -> std::path::PathBuf {
        let directory = std::env::temp_dir().join(format!("pdca-config-test-{}", random_hex(8)));
        fs::create_dir_all(&directory).unwrap();
        directory
    }

    #[test]
    fn creates_a_config_on_first_run() {
        let directory = temporary_directory();
        let path = directory.join("desktop-config.json");
        let config = load_or_create_config(&path).unwrap();
        assert_eq!(config.email, "local@pdca.local");
        assert_eq!(config.auth_secret.len(), 64);
        assert!(path.is_file());
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn reads_existing_config_with_legacy_fields() {
        let directory = temporary_directory();
        let path = directory.join("desktop-config.json");
        fs::write(
            &path,
            r#"{"email":"legacy@pdca.local","authSecret":"0123456789abcdef","password":"old-field"}"#,
        )
        .unwrap();
        let config = load_or_create_config(&path).unwrap();
        assert_eq!(config.email, "legacy@pdca.local");
        assert_eq!(config.auth_secret, "0123456789abcdef");
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn refuses_to_overwrite_a_broken_config() {
        let directory = temporary_directory();
        let path = directory.join("desktop-config.json");
        let broken = "{ not-json";
        fs::write(&path, broken).unwrap();
        assert!(load_or_create_config(&path).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), broken);
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn refuses_to_create_a_new_secret_for_existing_data() {
        let directory = temporary_directory();
        let pglite = directory.join("pglite");
        fs::create_dir_all(&pglite).unwrap();
        fs::write(pglite.join("PG_VERSION"), "17\n").unwrap();
        let path = directory.join("desktop-config.json");
        assert!(load_or_create_config(&path).is_err());
        assert!(!path.exists());
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn simplifies_windows_verbatim_resource_paths() {
        let verbatim = std::path::PathBuf::from(r"\\?\E:\pdca\runtime");
        assert_eq!(
            dunce::simplified(&verbatim),
            std::path::Path::new(r"E:\pdca\runtime")
        );
    }
}
