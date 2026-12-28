use crate::config::unix_timestamp;
use std::{
    fs,
    io::{BufRead, BufReader, Read, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    thread,
};

/// Rotate `desktop.log` before a write would push it past 5 MiB.
pub const MAX_LOG_BYTES: u64 = 5 * 1024 * 1024;
/// Keep the current file plus `.1`, `.2` and `.3`.
pub const MAX_LOG_BACKUPS: usize = 3;

pub fn append_log(log_dir: &Path, file: &str, message: &str) {
    append_log_with_limits(log_dir, file, message, MAX_LOG_BYTES, MAX_LOG_BACKUPS);
}

fn rotated_path(path: &Path, index: usize) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(format!(".{index}"));
    PathBuf::from(name)
}

/// `desktop.log` -> `.1`, `.1` -> `.2`, ... dropping the oldest backup.
fn rotate(path: &Path, backups: usize) {
    if backups == 0 {
        let _ = fs::remove_file(path);
        return;
    }
    for index in (1..backups).rev() {
        let from = rotated_path(path, index);
        let to = rotated_path(path, index + 1);
        if from.is_file() {
            let _ = fs::remove_file(&to);
            let _ = fs::rename(&from, &to);
        }
    }
    let first = rotated_path(path, 1);
    let _ = fs::remove_file(&first);
    let _ = fs::rename(path, &first);
}

/// Append one timestamped line. Rotation happens before writing, so the live file stays
/// below the limit unless a single line is larger than the limit.
pub fn append_log_with_limits(
    log_dir: &Path,
    file: &str,
    message: &str,
    max_bytes: u64,
    backups: usize,
) {
    let _ = fs::create_dir_all(log_dir);
    let path = log_dir.join(file);
    let line = format!("[{}] {message}\n", unix_timestamp());
    let current_size = fs::metadata(&path).map(|metadata| metadata.len()).unwrap_or(0);
    if current_size > 0 && current_size.saturating_add(line.len() as u64) > max_bytes {
        rotate(&path, backups);
    }
    if let Ok(mut output) = fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = output.write_all(line.as_bytes());
    }
}

/// Append a raw (already line-formatted) chunk with the same rotation policy as desktop.log.
pub fn append_raw_log_with_limits(
    log_dir: &Path,
    file: &str,
    bytes: &[u8],
    max_bytes: u64,
    backups: usize,
) {
    let _ = fs::create_dir_all(log_dir);
    let path = log_dir.join(file);
    let current_size = fs::metadata(&path).map(|metadata| metadata.len()).unwrap_or(0);
    if current_size > 0 && current_size.saturating_add(bytes.len() as u64) > max_bytes {
        rotate(&path, backups);
    }
    if let Ok(mut output) = fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = output.write_all(bytes);
    }
}

/// Forward a child stream line by line into a size-rotated log. The lock serializes the
/// stdout and stderr pumps so both write complete records to the same file without racing.
pub fn spawn_log_pump<R: Read + Send + 'static>(
    reader: R,
    log_dir: PathBuf,
    file: &'static str,
    lock: Arc<Mutex<()>>,
) {
    thread::spawn(move || {
        let mut reader = BufReader::new(reader);
        let mut line = Vec::new();
        loop {
            line.clear();
            match reader.read_until(b'\n', &mut line) {
                Ok(0) => break,
                Ok(_) => {
                    let _guard = lock.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
                    append_raw_log_with_limits(
                        &log_dir,
                        file,
                        &line,
                        MAX_LOG_BYTES,
                        MAX_LOG_BACKUPS,
                    );
                }
                Err(_) => break,
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::{append_log_with_limits, append_raw_log_with_limits, rotated_path};
    use std::fs;

    fn temporary_directory() -> std::path::PathBuf {
        let directory = std::env::temp_dir().join(format!(
            "pdca-log-test-{}",
            crate::config::random_hex(8)
        ));
        fs::create_dir_all(&directory).unwrap();
        directory
    }

    fn read(path: &std::path::Path) -> String {
        fs::read_to_string(path).unwrap_or_default()
    }

    #[test]
    fn appends_without_rotating_while_under_the_limit() {
        let directory = temporary_directory();
        for index in 0..3 {
            append_log_with_limits(&directory, "desktop.log", &format!("line-{index}"), 10_000, 3);
        }
        let path = directory.join("desktop.log");
        let content = read(&path);
        assert!(content.contains("line-0"));
        assert!(content.contains("line-2"));
        assert!(!rotated_path(&path, 1).exists());
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn rotates_before_writing_and_keeps_three_backups() {
        let directory = temporary_directory();
        let limit = 200;
        for index in 0..40 {
            append_log_with_limits(
                &directory,
                "desktop.log",
                &format!("entry-{index:03} {}", "x".repeat(30)),
                limit,
                3,
            );
        }
        let path = directory.join("desktop.log");
        let current = read(&path);
        assert!(current.contains("entry-039"));
        assert!(!current.contains("entry-000"));
        assert!(fs::metadata(&path).unwrap().len() <= limit);
        for index in 1..=3 {
            let backup = rotated_path(&path, index);
            assert!(backup.is_file(), "missing {backup:?}");
            assert!(fs::metadata(&backup).unwrap().len() <= limit);
        }
        assert!(!rotated_path(&path, 4).exists());
        // The oldest rotation is the droppable one; the most recent backup holds the
        // entries written just before the current file.
        assert!(read(&rotated_path(&path, 1)).contains("entry-038"));
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn writes_an_oversized_single_line_without_looping() {
        let directory = temporary_directory();
        let message = "y".repeat(512);
        append_log_with_limits(&directory, "desktop.log", &message, 64, 3);
        append_log_with_limits(&directory, "desktop.log", "after", 64, 3);
        let path = directory.join("desktop.log");
        assert_eq!(read(&path).matches(&message).count(), 0);
        assert!(read(&rotated_path(&path, 1)).contains(&message));
        assert!(read(&path).contains("after"));
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn rotates_raw_server_log_lines_without_rewriting_content() {
        let directory = temporary_directory();
        let limit = 200;
        for index in 0..30 {
            let line = format!("{{\"event\":\"request\",\"n\":{index:02},\"pad\":\"{}\"}}\n", "z".repeat(20));
            append_raw_log_with_limits(&directory, "server.log", line.as_bytes(), limit, 3);
        }
        let path = directory.join("server.log");
        let current = read(&path);
        assert!(current.contains("\"n\":29"));
        assert!(!current.contains("\"n\":00"));
        assert!(fs::metadata(&path).unwrap().len() <= limit);
        let backup = read(&rotated_path(&path, 1));
        assert!(backup.contains("\"event\":\"request\""));
        assert!(!backup.contains("\"n\":29"));
        assert!(!rotated_path(&path, 4).exists());
        fs::remove_dir_all(directory).unwrap();
    }
}
