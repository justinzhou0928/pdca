use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Read, Write},
    net::{SocketAddr, TcpStream},
    path::{Path, PathBuf},
    time::Duration,
};

pub const HANDSHAKE_FILE_NAME: &str = "runtime-handshake.json";
const HEALTH_PROOF_PREFIX: &str = "pdca-health:";
const HEALTH_REQUEST_TIMEOUT: Duration = Duration::from_millis(3000);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Handshake {
    pub port: u16,
    pub pid: u32,
}

pub fn handshake_path(data_dir: &Path) -> PathBuf {
    data_dir.join(HANDSHAKE_FILE_NAME)
}

/// Removes the handshake left by a previous launch so a stale port can never be picked up.
pub fn clear_handshake(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!(
            "无法清理旧的桌面握手文件（{}）：{error}",
            path.display()
        )),
    }
}

fn hex_encode(bytes: &[u8]) -> String {
    let mut text = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        text.push_str(&format!("{byte:02x}"));
    }
    text
}

/// HMAC-SHA256 (RFC 2104) built directly on sha2. The server derives its proof with
/// Node's `createHmac("sha256", token)`, so the two must produce identical bytes.
pub fn hmac_sha256_hex(key: &[u8], message: &[u8]) -> String {
    const BLOCK_SIZE: usize = 64;
    let mut normalized = if key.len() > BLOCK_SIZE {
        Sha256::digest(key).to_vec()
    } else {
        key.to_vec()
    };
    normalized.resize(BLOCK_SIZE, 0);
    let mut inner_pad = [0x36_u8; BLOCK_SIZE];
    let mut outer_pad = [0x5c_u8; BLOCK_SIZE];
    for index in 0..BLOCK_SIZE {
        inner_pad[index] ^= normalized[index];
        outer_pad[index] ^= normalized[index];
    }
    let mut inner = Sha256::new();
    inner.update(inner_pad);
    inner.update(message);
    let inner_digest = inner.finalize();
    let mut outer = Sha256::new();
    outer.update(outer_pad);
    outer.update(inner_digest);
    hex_encode(&outer.finalize())
}

/// `hex(HMAC-SHA256(bootstrap_token, "pdca-health:" + challenge))`.
pub fn health_proof(token: &str, challenge: &str) -> String {
    let message = format!("{HEALTH_PROOF_PREFIX}{challenge}");
    hmac_sha256_hex(token.as_bytes(), message.as_bytes())
}

/// Validates that the handshake belongs to this launch: the challenge must equal the random
/// value generated for this start and the PID must be the Node child we spawned.
pub fn parse_handshake(
    text: &str,
    expected_challenge: &str,
    expected_pid: u32,
) -> Result<Handshake, String> {
    #[derive(serde::Deserialize)]
    struct RawHandshake {
        port: u16,
        pid: u32,
        challenge: String,
    }
    let raw: RawHandshake =
        serde_json::from_str(text).map_err(|error| format!("握手文件内容无效：{error}"))?;
    if raw.challenge != expected_challenge {
        return Err("握手文件中的挑战值与本轮启动不匹配".to_string());
    }
    if raw.pid != expected_pid {
        return Err(format!(
            "握手文件中的进程号 {} 与本轮启动的子进程 {} 不匹配",
            raw.pid, expected_pid
        ));
    }
    if raw.port == 0 {
        return Err("握手文件声明了无效端口 0".to_string());
    }
    Ok(Handshake {
        port: raw.port,
        pid: raw.pid,
    })
}

fn split_response(response: &[u8]) -> Result<(String, &[u8]), String> {
    let position = response
        .windows(4)
        .position(|window| window == b"\r\n\r\n")
        .ok_or_else(|| "健康检查响应格式无效".to_string())?;
    let head = String::from_utf8_lossy(&response[..position]).into_owned();
    Ok((head, &response[position + 4..]))
}

fn status_code(head: &str) -> Option<u16> {
    head.lines()
        .next()?
        .split_whitespace()
        .nth(1)?
        .parse::<u16>()
        .ok()
}

fn is_chunked(head: &str) -> bool {
    head.lines().skip(1).any(|line| {
        line.split_once(':').is_some_and(|(name, value)| {
            name.trim().eq_ignore_ascii_case("transfer-encoding")
                && value.to_ascii_lowercase().contains("chunked")
        })
    })
}

fn decode_chunked(mut body: &[u8]) -> Result<Vec<u8>, String> {
    let mut decoded = Vec::new();
    loop {
        let line_end = body
            .windows(2)
            .position(|window| window == b"\r\n")
            .ok_or_else(|| "分块响应格式无效".to_string())?;
        let line = String::from_utf8_lossy(&body[..line_end]);
        let size_text = line.split(';').next().unwrap_or("").trim();
        let size = usize::from_str_radix(size_text, 16)
            .map_err(|_| "分块响应大小无效".to_string())?;
        body = &body[line_end + 2..];
        if size == 0 {
            break;
        }
        if body.len() < size + 2 {
            return Err("分块响应内容不完整".to_string());
        }
        decoded.extend_from_slice(&body[..size]);
        body = &body[size + 2..];
    }
    Ok(decoded)
}

fn get_json(port: u16, path: &str) -> Result<(u16, Vec<u8>), String> {
    let address = format!("127.0.0.1:{port}")
        .parse::<SocketAddr>()
        .map_err(|error| format!("无效的本地服务地址：{error}"))?;
    let mut stream = TcpStream::connect_timeout(&address, HEALTH_REQUEST_TIMEOUT)
        .map_err(|error| format!("无法连接本地服务：{error}"))?;
    let _ = stream.set_read_timeout(Some(HEALTH_REQUEST_TIMEOUT));
    let _ = stream.set_write_timeout(Some(HEALTH_REQUEST_TIMEOUT));
    let request = format!(
        "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAccept: application/json\r\nConnection: close\r\n\r\n"
    );
    stream
        .write_all(request.as_bytes())
        .map_err(|error| format!("无法发送健康检查请求：{error}"))?;
    let mut response = Vec::new();
    stream
        .read_to_end(&mut response)
        .map_err(|error| format!("无法读取健康检查响应：{error}"))?;
    let (head, body) = split_response(&response)?;
    let status = status_code(&head).ok_or_else(|| "健康检查响应缺少状态码".to_string())?;
    let body = if is_chunked(&head) {
        decode_chunked(body)?
    } else {
        body.to_vec()
    };
    Ok((status, body))
}

fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    if left.len() != right.len() {
        return false;
    }
    left.iter()
        .zip(right.iter())
        .fold(0_u8, |difference, (a, b)| difference | (a ^ b))
        == 0
}

/// Requests `/api/health?challenge=<challenge>` on the reported port and only reports
/// success when the JSON proof equals the HMAC derived from the per-launch bootstrap token.
pub fn check_health(port: u16, challenge: &str, token: &str) -> Result<(), String> {
    let path = format!("/api/health?challenge={challenge}");
    let (status, body) = get_json(port, &path)?;
    if status != 200 {
        return Err(format!("健康检查返回 HTTP {status}"));
    }
    let payload: serde_json::Value = serde_json::from_slice(&body)
        .map_err(|error| format!("健康检查响应不是有效 JSON：{error}"))?;
    let proof = payload
        .get("proof")
        .and_then(|value| value.as_str())
        .unwrap_or("");
    let expected = health_proof(token, challenge);
    if proof.is_empty() || !constant_time_eq(proof.as_bytes(), expected.as_bytes()) {
        return Err("健康检查证明校验失败（响应缺少 proof 或与会话令牌不匹配）".to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{
        check_health, clear_handshake, decode_chunked, handshake_path, health_proof,
        hmac_sha256_hex, parse_handshake,
    };
    use std::{
        fs,
        io::{Read, Write},
        net::TcpListener,
        thread,
    };

    #[test]
    fn hmac_matches_rfc4231_and_node_reference_values() {
        assert_eq!(
            hmac_sha256_hex(b"Jefe", b"what do ya want for nothing?"),
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
        assert_eq!(
            health_proof(
                "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
                "abc123"
            ),
            "d8ad2d1c6f2199e2df7b0a48dfbe099f2b6f730503b17e360628ac6730ffc0a1"
        );
        assert_eq!(
            health_proof("launch-token", "challenge-value"),
            "9996fb340d252874e3d45f7a89f90bbe0625355aac6404e4b07225bcc1f28e89"
        );
    }

    #[test]
    fn accepts_handshake_only_for_this_challenge_and_process() {
        let text = r#"{"port":51234,"pid":4321,"challenge":"round-challenge"}"#;
        let parsed = parse_handshake(text, "round-challenge", 4321).unwrap();
        assert_eq!(parsed.port, 51234);
        assert_eq!(parsed.pid, 4321);

        assert!(parse_handshake(text, "stale-challenge", 4321).is_err());
        assert!(parse_handshake(text, "round-challenge", 9999).is_err());
        assert!(parse_handshake(
            r#"{"port":0,"pid":4321,"challenge":"round-challenge"}"#,
            "round-challenge",
            4321
        )
        .is_err());
        assert!(parse_handshake(
            r#"{"port":70000,"pid":4321,"challenge":"round-challenge"}"#,
            "round-challenge",
            4321
        )
        .is_err());
        assert!(parse_handshake("{ truncated", "round-challenge", 4321).is_err());
        assert!(parse_handshake(
            r#"{"port":51234,"challenge":"round-challenge"}"#,
            "round-challenge",
            4321
        )
        .is_err());
    }

    #[test]
    fn handshake_path_lives_at_the_data_directory_root() {
        assert_eq!(
            handshake_path(std::path::Path::new(r"C:\data\PDCA")),
            std::path::Path::new(r"C:\data\PDCA\runtime-handshake.json")
        );
        let directory = std::env::temp_dir().join(format!(
            "pdca-handshake-test-{}",
            crate::config::random_hex(8)
        ));
        fs::create_dir_all(&directory).unwrap();
        let path = handshake_path(&directory);
        fs::write(&path, "stale").unwrap();
        clear_handshake(&path).unwrap();
        assert!(!path.exists());
        clear_handshake(&path).unwrap();
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn decodes_chunked_health_bodies() {
        let decoded = decode_chunked(b"5\r\nhello\r\n6;ext=1\r\n world\r\n0\r\n\r\n").unwrap();
        assert_eq!(decoded, b"hello world");
        assert!(decode_chunked(b"5\r\nhel").is_err());
    }

    fn serve_once(response: Vec<u8>) -> u16 {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let mut request = [0_u8; 2048];
                let _ = stream.read(&mut request);
                let _ = stream.write_all(&response);
                let _ = stream.flush();
            }
        });
        port
    }

    fn json_response(status: &str, body: &str) -> Vec<u8> {
        format!(
            "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
        .into_bytes()
    }

    #[test]
    fn health_check_requires_status_200_and_a_matching_proof() {
        let token = "bootstrap-token";
        let challenge = "round-challenge";
        let proof = health_proof(token, challenge);

        let port = serve_once(json_response(
            "200 OK",
            &format!(r#"{{"status":"ok","proof":"{proof}"}}"#),
        ));
        assert!(check_health(port, challenge, token).is_ok());

        let port = serve_once(json_response(
            "200 OK",
            &format!(r#"{{"status":"ok","proof":"{proof}"}}"#),
        ));
        assert!(check_health(port, challenge, "other-token").is_err());

        let port = serve_once(json_response("200 OK", r#"{"status":"ok"}"#));
        assert!(check_health(port, challenge, token).is_err());

        let port = serve_once(json_response("503 Service Unavailable", r#"{"status":"unavailable"}"#));
        assert!(check_health(port, challenge, token).is_err());

        let port = serve_once(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\nzz\r\n".to_vec());
        assert!(check_health(port, challenge, token).is_err());
    }
}
