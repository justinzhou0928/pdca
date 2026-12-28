/// Interval between session checks inside the local page.
pub const GUARD_INTERVAL_MS: u32 = 1500;
pub const GUARD_OVERLAY_ID: &str = "pdca-desktop-session-error";

const GUARD_TEMPLATE: &str = r#"(function () {
  "use strict";
  var token = __PDCA_TOKEN__;
  var logDir = __PDCA_LOG_DIR__;
  var retryMs = __PDCA_INTERVAL_MS__;
  var pending = false;
  var overlay = null;
  var statusNode = null;

  function removeOverlay() {
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
    statusNode = null;
  }

  function ensureOverlay() {
    if (overlay) return;
    var host = document.body || document.documentElement;
    if (!host) return;
    var backdrop = document.createElement("div");
    backdrop.id = "__PDCA_OVERLAY_ID__";
    backdrop.setAttribute("role", "alert");
    backdrop.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.55);font-family:'Microsoft YaHei',system-ui,sans-serif;";
    var panel = document.createElement("div");
    panel.style.cssText = "max-width:520px;margin:24px;padding:24px 28px;border-radius:12px;background:#fff;color:#0f172a;box-shadow:0 18px 48px rgba(0,0,0,.28);line-height:1.7;";
    var title = document.createElement("h2");
    title.textContent = "本地会话初始化失败";
    title.style.cssText = "margin:0 0 10px;font-size:18px;";
    var message = document.createElement("p");
    message.textContent = "无法建立或恢复本地登录会话。请确认本地服务仍在运行，然后点击「重试」；如果问题持续出现，请查看日志目录中的 server.log 与 desktop.log。";
    message.style.cssText = "margin:0 0 12px;font-size:14px;";
    var log = document.createElement("p");
    log.textContent = "日志目录：" + logDir;
    log.style.cssText = "margin:0 0 12px;font-size:13px;color:#475569;word-break:break-all;";
    statusNode = document.createElement("p");
    statusNode.textContent = "正在检查本地会话…";
    statusNode.style.cssText = "margin:0 0 16px;font-size:13px;color:#b91c1c;min-height:1.2em;";
    var button = document.createElement("button");
    button.type = "button";
    button.textContent = "重试";
    button.style.cssText = "padding:8px 20px;border:0;border-radius:8px;background:#4b57e0;color:#fff;font-size:14px;cursor:pointer;";
    button.addEventListener("click", function () {
      if (statusNode) statusNode.textContent = "正在重试…";
      if (!pending) check();
    });
    panel.appendChild(title);
    panel.appendChild(message);
    panel.appendChild(log);
    panel.appendChild(statusNode);
    panel.appendChild(button);
    backdrop.appendChild(panel);
    host.appendChild(backdrop);
    overlay = backdrop;
  }

  function showFailure(status) {
    var detail = status > 0
      ? "本地会话请求失败（HTTP " + status + "）。"
      : "无法连接本地服务或请求被中断。";
    try {
      ensureOverlay();
      if (statusNode) {
        statusNode.textContent = detail + " 请点击「重试」；若仍失败，请把日志目录中的日志提供给支持人员。";
      }
    } catch (error) {
      // The page may be tearing down; the next timer tick retries.
    }
  }

  function fetchWithTimeout(url, options) {
    return new Promise(function (resolve, reject) {
      var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (controller) controller.abort();
        reject(new Error("timeout"));
      }, 8000);
      options = options || {};
      if (controller) options.signal = controller.signal;
      fetch(url, options).then(function (response) {
        clearTimeout(timer);
        resolve(response);
      }, function (error) {
        clearTimeout(timer);
        reject(error);
      });
    });
  }

  function readSession(response) {
    if (!response.ok) return null;
    return response.json().then(function (data) {
      return data && data.user ? data : null;
    }, function () {
      return null;
    });
  }

  function check() {
    if (pending) return;
    pending = true;
    fetchWithTimeout("/api/auth/get-session", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" }
    }).then(function (response) {
      return readSession(response);
    }, function () {
      return null;
    }).then(function (session) {
      if (session) {
        removeOverlay();
        pending = false;
        return;
      }
      return fetchWithTimeout("/api/desktop/session", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "x-desktop-bootstrap-token": token
        },
        body: "{}"
      }).then(function (response) {
        pending = false;
        if (response.ok) {
          removeOverlay();
          window.location.reload();
          return;
        }
        showFailure(response.status);
      }, function () {
        pending = false;
        showFailure(0);
      });
    }).then(null, function () {
      pending = false;
      showFailure(0);
    });
  }

  check();
  setInterval(check, retryMs);
  document.addEventListener("DOMContentLoaded", check);
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) check();
  });
})();"#;

/// Escape a value for embedding in a double-quoted JavaScript string literal. Besides the
/// usual JSON escapes, `<`, `>` and `&` are unicode-escaped so the script is safe even if a
/// future build inlines it into HTML, and U+2028/U+2029 stay valid in older JS engines.
pub fn js_string_literal(value: &str) -> String {
    let mut escaped = String::with_capacity(value.len() + 2);
    escaped.push('"');
    for character in value.chars() {
        match character {
            '\\' => escaped.push_str("\\\\"),
            '"' => escaped.push_str("\\\""),
            '\n' => escaped.push_str("\\n"),
            '\r' => escaped.push_str("\\r"),
            '\t' => escaped.push_str("\\t"),
            '\u{08}' => escaped.push_str("\\b"),
            '\u{0c}' => escaped.push_str("\\f"),
            '<' => escaped.push_str("\\u003c"),
            '>' => escaped.push_str("\\u003e"),
            '&' => escaped.push_str("\\u0026"),
            '\u{2028}' => escaped.push_str("\\u2028"),
            '\u{2029}' => escaped.push_str("\\u2029"),
            control if control < '\u{20}' || control == '\u{7f}' => {
                escaped.push_str(&format!("\\u{:04x}", control as u32));
            }
            other => escaped.push(other),
        }
    }
    escaped.push('"');
    escaped
}

/// Builds the script injected only into pages that passed the local-origin check.
pub fn bootstrap_guard_script(token: &str, log_dir: &str) -> String {
    GUARD_TEMPLATE
        .replace("__PDCA_TOKEN__", &js_string_literal(token))
        .replace("__PDCA_LOG_DIR__", &js_string_literal(log_dir))
        .replace("__PDCA_OVERLAY_ID__", GUARD_OVERLAY_ID)
        .replace("__PDCA_INTERVAL_MS__", &GUARD_INTERVAL_MS.to_string())
}

#[cfg(test)]
mod tests {
    use super::{bootstrap_guard_script, js_string_literal, GUARD_INTERVAL_MS, GUARD_OVERLAY_ID};

    #[test]
    fn string_literal_escapes_quotes_backslashes_controls_and_markup() {
        let value = "a\"b\\c\nd\re\tf\u{2028}g</script>&";
        let literal = js_string_literal(value);
        assert_eq!(
            literal,
            "\"a\\\"b\\\\c\\nd\\re\\tf\\u2028g\\u003c/script\\u003e\\u0026\""
        );
        assert!(!literal.contains('\n'));
        assert!(!literal.contains('\r'));
        assert!(!literal.contains("</script>"));
        assert_eq!(js_string_literal("普通文本"), "\"普通文本\"");
    }

    #[test]
    fn guard_embeds_token_and_log_directory_as_safe_strings() {
        let token = "dead\"beef\\00\n";
        let log_dir = r"C:\Users\测试\AppData\Roaming\PDCA\logs";
        let script = bootstrap_guard_script(token, log_dir);
        assert!(script.contains("\"dead\\\"beef\\\\00\\n\""));
        assert!(script.contains(r#""C:\\Users\\测试\\AppData\\Roaming\\PDCA\\logs""#));
        assert!(script.contains(&format!("var retryMs = {GUARD_INTERVAL_MS};")));
        assert!(script.contains("/api/auth/get-session"));
        assert!(script.contains("/api/desktop/session"));
        assert!(script.contains("x-desktop-bootstrap-token"));
        assert!(script.contains("本地会话初始化失败"));
        assert!(script.contains("日志目录："));
        assert!(script.contains("重试"));
        assert!(script.contains(GUARD_OVERLAY_ID));
        assert!(script.contains("location.reload()"));
        assert!(!script.contains("innerHTML"));
        assert!(!script.contains("__PDCA_"));
    }
}
