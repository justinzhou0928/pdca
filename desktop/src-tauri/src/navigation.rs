use tauri::Url;

/// Result of checking one navigation request against the loopback origin of this launch.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NavigationDecision {
    /// Stay in the WebView.
    Allow,
    /// Hand the URL to the system browser and cancel navigation.
    OpenExternal,
    /// Refuse silently (unsupported scheme, malformed URL or credentials in the URL).
    Deny,
}

/// Exact scheme/host/port comparison. Userinfo is never accepted, so
/// `http://127.0.0.1:port@evil.example` cannot be mistaken for the local origin.
pub fn is_same_local_origin(candidate: &Url, base_url: &str) -> bool {
    let Ok(base) = Url::parse(base_url) else {
        return false;
    };
    if base.scheme() != "http" || base.host_str() != Some("127.0.0.1") {
        return false;
    }
    candidate.scheme() == "http"
        && candidate.host_str() == Some("127.0.0.1")
        && candidate.port_or_known_default() == base.port_or_known_default()
        && candidate.username().is_empty()
        && candidate.password().is_none()
}

pub fn classify_navigation_url(candidate: &Url, base_url: &str) -> NavigationDecision {
    if !candidate.username().is_empty() || candidate.password().is_some() {
        return NavigationDecision::Deny;
    }
    match candidate.scheme() {
        "http" | "https" => {
            if is_same_local_origin(candidate, base_url) {
                NavigationDecision::Allow
            } else {
                NavigationDecision::OpenExternal
            }
        }
        "about" => {
            if candidate.as_str() == "about:blank" {
                NavigationDecision::Allow
            } else {
                NavigationDecision::Deny
            }
        }
        _ => NavigationDecision::Deny,
    }
}

pub fn classify_navigation(raw: &str, base_url: &str) -> NavigationDecision {
    match Url::parse(raw) {
        Ok(candidate) => classify_navigation_url(&candidate, base_url),
        Err(_) => NavigationDecision::Deny,
    }
}

#[cfg(test)]
mod tests {
    use super::{classify_navigation, is_same_local_origin, NavigationDecision};
    use tauri::Url;

    const BASE: &str = "http://127.0.0.1:43123";

    #[test]
    fn allows_only_the_current_loopback_origin() {
        for raw in [
            "http://127.0.0.1:43123/",
            "http://127.0.0.1:43123/today?x=1#section",
            "http://127.0.0.1:43123/assets/index.js",
            // The URL parser normalises these spellings to the literal loopback host,
            // and the WebView requests the same local server for them.
            "http://0x7f000001:43123/today",
            "http://2130706433:43123/today",
        ] {
            assert_eq!(classify_navigation(raw, BASE), NavigationDecision::Allow, "{raw}");
        }
        assert_eq!(
            classify_navigation("about:blank", BASE),
            NavigationDecision::Allow
        );
    }

    #[test]
    fn rejects_other_hosts_ports_and_schemes_for_local_access() {
        for raw in [
            "http://127.0.0.1:43124/today",
            "http://localhost:43123/today",
            "http://127.0.0.1.evil.example:43123/",
            "https://127.0.0.1:43123/today",
            "http://[::1]:43123/today",
        ] {
            assert_eq!(
                classify_navigation(raw, BASE),
                NavigationDecision::OpenExternal,
                "{raw}"
            );
            assert!(!is_same_local_origin(&Url::parse(raw).unwrap(), BASE), "{raw}");
        }
    }

    #[test]
    fn rejects_userinfo_even_when_the_host_looks_local() {
        for raw in [
            "http://127.0.0.1:43123@evil.example/",
            "http://user@127.0.0.1:43123/today",
            "http://user:pass@127.0.0.1:43123/today",
            "http://127.0.0.1%3A43123@evil.example/",
        ] {
            assert_eq!(classify_navigation(raw, BASE), NavigationDecision::Deny, "{raw}");
        }
    }

    #[test]
    fn opens_external_web_urls_but_denies_other_schemes() {
        for raw in [
            "https://example.com/docs",
            "http://example.com/",
            "https://example.com:8443/path?q=1",
        ] {
            assert_eq!(
                classify_navigation(raw, BASE),
                NavigationDecision::OpenExternal,
                "{raw}"
            );
        }
        for raw in [
            "about:srcdoc",
            "about:blank#fragment",
            "javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "file:///C:/Windows/win.ini",
            "mailto:someone@example.com",
            "ms-settings:privacy",
            "not a url",
        ] {
            assert_eq!(classify_navigation(raw, BASE), NavigationDecision::Deny, "{raw}");
        }
    }

    #[test]
    fn rejects_invalid_base_urls() {
        assert!(!is_same_local_origin(
            &Url::parse("http://127.0.0.1:43123/today").unwrap(),
            "https://127.0.0.1:43123"
        ));
        assert!(!is_same_local_origin(
            &Url::parse("http://127.0.0.1:43123/today").unwrap(),
            "not a url"
        ));
    }
}
