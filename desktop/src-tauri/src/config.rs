use rand::RngCore;
use serde::{Deserialize, Serialize};
use std::{
    env, fs,
    fs::OpenOptions,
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

#[derive(Debug, Serialize, Deserialize)]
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

fn generated_config() -> DesktopConfig {
    DesktopConfig {
        email: "local@pdca.local".to_string(),
        auth_secret: random_hex(32),
    }
}

fn data_dir_of(path: &Path) -> &Path {
    path.parent()
        .filter(|parent| !parent.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."))
}

fn has_existing_database(path: &Path) -> bool {
    data_dir_of(path).join("pglite").join("PG_VERSION").is_file()
}

fn missing_config_message(path: &Path) -> String {
    format!(
        "检测到已有本地数据库但缺少桌面配置：{}\n请从备份恢复 desktop-config.json；为避免覆盖旧账号密钥，应用不会自动生成新配置。",
        path.display()
    )
}

fn parse_config(text: &str) -> Result<DesktopConfig, String> {
    let config: DesktopConfig =
        serde_json::from_str(text).map_err(|error| format!("JSON 解析失败：{error}"))?;
    if config.email.trim().is_empty() || config.auth_secret.trim().is_empty() {
        return Err("缺少邮箱或密钥字段".to_string());
    }
    Ok(config)
}

/// Keep the unusable file next to the config so a user can still inspect or recover it.
fn preserve_broken_config(path: &Path) -> Result<PathBuf, String> {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0);
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("desktop-config.json");
    let mut backup = path.with_file_name(format!("{name}.corrupt-{stamp}"));
    let mut counter = 1;
    while backup.exists() {
        backup = path.with_file_name(format!("{name}.corrupt-{stamp}-{counter}"));
        counter += 1;
    }
    fs::rename(path, &backup).map_err(|error| {
        format!("无法保留损坏的桌面配置文件（{}）：{error}", path.display())
    })?;
    Ok(backup)
}

pub fn load_or_create_config(path: &Path) -> Result<DesktopConfig, String> {
    let existing_database = has_existing_database(path);
    let text = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(error) if error.kind() == ErrorKind::NotFound => {
            // A data directory without its config means the derived local password is gone.
            // Never overwrite that situation with a new generated secret.
            if existing_database {
                return Err(missing_config_message(path));
            }
            let config = generated_config();
            save_config(path, &config)?;
            return Ok(config);
        }
        Err(error) => return Err(format!("无法读取桌面配置文件 {}：{error}", path.display())),
    };
    match parse_config(&text) {
        Ok(config) => Ok(config),
        Err(reason) => {
            if existing_database {
                return Err(format!(
                    "桌面配置文件损坏或缺少必要字段（{}）：{reason}\n检测到已有本地数据库，为避免覆盖旧账号密钥，应用不会自动生成新配置。\n请从备份恢复 desktop-config.json 后重新启动。",
                    path.display()
                ));
            }
            // Without a database there is no account to protect: keep the unreadable file
            // for diagnosis, then start from a clean config instead of refusing to launch.
            let backup = preserve_broken_config(path)?;
            let config = generated_config();
            save_config(path, &config).map_err(|error| {
                format!("{error}（损坏的旧配置已保留为 {}）", backup.display())
            })?;
            Ok(config)
        }
    }
}

/// Write to a sibling temporary file, flush it to disk, then atomically replace the target.
fn save_config(path: &Path, config: &DesktopConfig) -> Result<(), String> {
    let parent = data_dir_of(path);
    fs::create_dir_all(parent).map_err(|error| format!("无法创建数据目录：{error}"))?;
    let text = format!(
        "{}\n",
        serde_json::to_string_pretty(config).map_err(|error| error.to_string())?
    );
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("desktop-config.json");
    let temporary = parent.join(format!(".{name}.{}.tmp", random_hex(8)));
    let result = (|| -> std::io::Result<()> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)?;
        file.write_all(text.as_bytes())?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temporary, path)
    })();
    if let Err(error) = result {
        let _ = fs::remove_file(&temporary);
        return Err(format!("无法保存桌面配置：{error}"));
    }
    Ok(())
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
    use super::{load_or_create_config, random_hex, save_config, DesktopConfig};
    use std::fs;

    fn temporary_directory() -> std::path::PathBuf {
        let directory = std::env::temp_dir().join(format!("pdca-config-test-{}", random_hex(8)));
        fs::create_dir_all(&directory).unwrap();
        directory
    }

    fn names_starting_with(directory: &std::path::Path, prefix: &str) -> Vec<String> {
        fs::read_dir(directory)
            .unwrap()
            .filter_map(|entry| entry.ok())
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.starts_with(prefix))
            .collect()
    }

    #[test]
    fn creates_a_config_on_first_run() {
        let directory = temporary_directory();
        let path = directory.join("desktop-config.json");
        let config = load_or_create_config(&path).unwrap();
        assert_eq!(config.email, "local@pdca.local");
        assert_eq!(config.auth_secret.len(), 64);
        assert!(path.is_file());
        assert!(names_starting_with(&directory, ".desktop-config.json").is_empty());
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn ignores_unknown_fields_in_existing_config() {
        let directory = temporary_directory();
        let path = directory.join("desktop-config.json");
        fs::write(
            &path,
            r#"{"email":"existing@pdca.local","authSecret":"0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef","unknown":"field"}"#,
        )
        .unwrap();
        let config = load_or_create_config(&path).unwrap();
        assert_eq!(config.email, "existing@pdca.local");
        assert_eq!(config.auth_secret.len(), 64);
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn recovers_truncated_config_without_database() {
        let directory = temporary_directory();
        let path = directory.join("desktop-config.json");
        let truncated = r#"{"email":"local@pdca.local","authSecret":"0123456789"#;
        fs::write(&path, truncated).unwrap();

        let config = load_or_create_config(&path).unwrap();
        assert_eq!(config.email, "local@pdca.local");
        assert_eq!(config.auth_secret.len(), 64);

        let backups = names_starting_with(&directory, "desktop-config.json.corrupt-");
        assert_eq!(backups.len(), 1);
        assert_eq!(
            fs::read_to_string(directory.join(&backups[0])).unwrap(),
            truncated
        );
        let saved: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(saved["authSecret"], config.auth_secret);
        assert!(names_starting_with(&directory, ".desktop-config.json").is_empty());
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn recovers_missing_fields_without_database() {
        let directory = temporary_directory();
        let path = directory.join("desktop-config.json");
        fs::write(&path, r#"{"email":"local@pdca.local"}"#).unwrap();

        let config = load_or_create_config(&path).unwrap();
        assert_eq!(config.auth_secret.len(), 64);
        let backups = names_starting_with(&directory, "desktop-config.json.corrupt-");
        assert_eq!(backups.len(), 1);
        assert!(fs::read_to_string(&path).unwrap().contains("authSecret"));
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn refuses_to_overwrite_a_broken_config_when_database_exists() {
        let directory = temporary_directory();
        let pglite = directory.join("pglite");
        fs::create_dir_all(&pglite).unwrap();
        fs::write(pglite.join("PG_VERSION"), "17\n").unwrap();
        let path = directory.join("desktop-config.json");
        let broken = "{ not-json";
        fs::write(&path, broken).unwrap();

        let error = load_or_create_config(&path).unwrap_err();
        assert!(error.contains("已有本地数据库"), "{error}");
        assert_eq!(fs::read_to_string(&path).unwrap(), broken);
        assert!(names_starting_with(&directory, "desktop-config.json.corrupt-").is_empty());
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
    fn atomic_save_replaces_existing_file_without_leftover_temp() {
        let directory = temporary_directory();
        let path = directory.join("desktop-config.json");
        let first = DesktopConfig {
            email: "first@pdca.local".to_string(),
            auth_secret: random_hex(32),
        };
        let second = DesktopConfig {
            email: "second@pdca.local".to_string(),
            auth_secret: random_hex(32),
        };
        save_config(&path, &first).unwrap();
        save_config(&path, &second).unwrap();

        let saved: DesktopConfig =
            serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(saved.email, "second@pdca.local");
        assert_eq!(saved.auth_secret, second.auth_secret);
        assert!(!directory.join(".desktop-config.json").exists());
        let leftover_tmp: Vec<String> = fs::read_dir(&directory)
            .unwrap()
            .filter_map(|entry| entry.ok())
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.ends_with(".tmp"))
            .collect();
        assert!(leftover_tmp.is_empty(), "{leftover_tmp:?}");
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
