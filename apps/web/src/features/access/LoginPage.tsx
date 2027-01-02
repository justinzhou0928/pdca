import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import {
  getAuthMethods,
  signInEmail,
  signUpEmail,
  startGithubLogin,
  type AuthMethods,
} from "../../api/auth";
import { useAuth } from "../../lib/auth";
import { Icon } from "../../lib/ui";
import { LanguageSwitcher } from "../../components/LanguageSwitcher";

type Mode = "signin" | "signup";

export function LoginPage() {
  const { t } = useTranslation();
  const { refresh } = useAuth();
  const location = useLocation();
  // 项目邀请链接（/join?token=…）的访问者，即使实例关闭了自助注册也要能注册账号接受邀请。
  const inviteToken =
    location.pathname.startsWith("/join") && location.search
      ? (new URLSearchParams(location.search).get("token")?.trim() ?? "")
      : "";
  const [mode, setMode] = useState<Mode>(inviteToken ? "signup" : "signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [methods, setMethods] = useState<AuthMethods>({
    password: true,
    github: false,
    registration: true,
  });
  const canRegister = methods.registration || inviteToken.length > 0;

  useEffect(() => {
    let active = true;
    void getAuthMethods().then((result) => {
      if (active) setMethods(result);
    });
    return () => {
      active = false;
    };
  }, []);

  function switchMode(next: Mode): void {
    setMode(next);
    setError(null);
  }

  useEffect(() => {
    if (!canRegister && mode === "signup") setMode("signin");
  }, [canRegister, mode]);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError(t("login.required"));
      return;
    }
    if (mode === "signup") {
      if (!name.trim()) {
        setError(t("login.nameRequired"));
        return;
      }
      if (password.length < 10) {
        setError(t("login.passwordMin"));
        return;
      }
    }

    setBusy(true);
    try {
      const result =
        mode === "signin"
          ? await signInEmail(email.trim(), password)
          : await signUpEmail(name.trim(), email.trim(), password);
      if (result.error) {
        setError(result.error);
        return;
      }
      await refresh({ force: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("login.failed"));
    } finally {
      setBusy(false);
    }
  }

  async function loginWithGithub(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const message = await startGithubLogin();
      if (message) setError(message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("auth.githubFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-shell">
        <aside className="login-showcase">
          <div className="login-showcase__brand">
            <span className="brand-mark">
              <Icon name="target" />
            </span>
            <div>
              <strong>{t("app.name")}</strong>
              <small>{t("app.tagline")}</small>
            </div>
          </div>
          <div className="login-showcase__body">
            <div className="login-showcase__eyebrow">PLAN · DO · CHECK · ACT</div>
            <h2>
              {t("login.showcase.title1")}
              <br />
              {t("login.showcase.title2")}
            </h2>
            <p>{t("login.showcase.body")}</p>
            <ul className="login-showcase__list">
              <li>
                <span className="login-showcase__tick">
                  <Icon name="check" />
                </span>
                {t("login.showcase.point1")}
              </li>
              <li>
                <span className="login-showcase__tick">
                  <Icon name="check" />
                </span>
                {t("login.showcase.point2")}
              </li>
              <li>
                <span className="login-showcase__tick">
                  <Icon name="check" />
                </span>
                {t("login.showcase.point3")}
              </li>
            </ul>
          </div>
          <div className="login-showcase__foot">{t("login.showcase.foot")}</div>
        </aside>

        <div className="login-card">
          <LanguageSwitcher className="login-language" />
          <div className="login-welcome">
            <div className="login-welcome__badge">
              <span className="brand-mark">
                <Icon name="target" />
              </span>
              <span className="eyebrow">{t("login.badge")}</span>
            </div>
            <h1>{mode === "signin" ? t("login.welcomeBack") : t("login.createAccount")}</h1>
            <p>{mode === "signin" ? t("login.subtitleSignIn") : t("login.subtitleSignUp")}</p>
          </div>

          <div className="login-tabs" role="tablist" aria-label={t("login.tabsAria")}>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signin"}
              className={`login-tab${mode === "signin" ? " is-active" : ""}`}
              onClick={() => switchMode("signin")}
            >
              {t("login.signIn")}
            </button>
            {canRegister && (
              <button
                type="button"
                role="tab"
                aria-selected={mode === "signup"}
                className={`login-tab${mode === "signup" ? " is-active" : ""}`}
                onClick={() => switchMode("signup")}
              >
                {t("login.signUp")}
              </button>
            )}
          </div>

          {error && (
            <div className="alert" role="alert">
              {error}
            </div>
          )}

          {methods.password && (
            <form className="login-form" onSubmit={(event) => void submit(event)}>
              {mode === "signup" && (
                <label className="form-field">
                  <span className="form-label">{t("login.name")}</span>
                  <input
                    className="form-input"
                    name="name"
                    autoComplete="name"
                    maxLength={80}
                    placeholder={t("login.namePlaceholder")}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
              )}
              <label className="form-field">
                <span className="form-label">{t("login.email")}</span>
                <input
                  className="form-input"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder={t("login.emailPlaceholder")}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label className="form-field">
                <span className="form-label">{t("login.password")}</span>
                <input
                  className="form-input"
                  name="password"
                  type="password"
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  required
                  minLength={mode === "signup" ? 10 : undefined}
                  maxLength={128}
                  placeholder={
                    mode === "signup"
                      ? t("login.passwordPlaceholderSignUp")
                      : t("login.passwordPlaceholderSignIn")
                  }
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              <button className="btn btn--primary login-submit" type="submit" disabled={busy}>
                {busy
                  ? t("login.busy")
                  : mode === "signin"
                    ? t("login.signIn")
                    : t("login.signUpSubmit")}
              </button>
            </form>
          )}

          {methods.github && (
            <>
              <div className="login-divider">
                <span>{t("login.or")}</span>
              </div>
              <button
                className="btn login-github"
                type="button"
                disabled={busy}
                onClick={() => void loginWithGithub()}
              >
                <Icon name="github" /> {t("login.github")}
              </button>
            </>
          )}

          <p className="login-note">
            {mode === "signin" ? t("login.noteSignIn") : t("login.noteSignUp")}
          </p>
        </div>
      </div>
    </div>
  );
}
