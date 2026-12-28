import { useEffect, useState, type FormEvent } from "react";
import {
  getAuthMethods,
  signInEmail,
  signUpEmail,
  startGithubLogin,
  type AuthMethods,
} from "../../api/auth";
import { useAuth } from "../../lib/auth";
import { Icon } from "../../lib/ui";

type Mode = "signin" | "signup";

export function LoginPage() {
  const { refresh } = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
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
    if (!methods.registration && mode === "signup") setMode("signin");
  }, [methods.registration, mode]);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("请填写邮箱和密码");
      return;
    }
    if (mode === "signup") {
      if (!name.trim()) {
        setError("请填写显示名称");
        return;
      }
      if (password.length < 10) {
        setError("密码至少需要 10 个字符");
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
      setError(cause instanceof Error ? cause.message : "登录失败，请检查网络后重试");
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
      setError(cause instanceof Error ? cause.message : "GitHub 登录失败，请稍后重试");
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
              <strong>PDCA</strong>
              <small>项目工作台</small>
            </div>
          </div>
          <div className="login-showcase__body">
            <div className="login-showcase__eyebrow">PLAN · DO · CHECK · ACT</div>
            <h2>
              让每一个目标，
              <br />
              都有清晰的下一步。
            </h2>
            <p>先对齐结果，把工作拆成任务，用检查推动下一步。一个安静、专注的 PDCA 工作台。</p>
            <ul className="login-showcase__list">
              <li>
                <span className="login-showcase__tick">
                  <Icon name="check" />
                </span>
                目标、任务、检查与复盘，闭环在同一个地方
              </li>
              <li>
                <span className="login-showcase__tick">
                  <Icon name="check" />
                </span>
                日历、定期任务与提醒，让节奏看得见
              </li>
              <li>
                <span className="login-showcase__tick">
                  <Icon name="check" />
                </span>
                自托管，项目与数据始终由你掌控
              </li>
            </ul>
          </div>
          <div className="login-showcase__foot">专注结果，让每一步都有依据。</div>
        </aside>

        <div className="login-card">
          <div className="login-welcome">
            <div className="login-welcome__badge">
              <span className="brand-mark">
                <Icon name="target" />
              </span>
              <span className="eyebrow">PDCA 工作台</span>
            </div>
            <h1>{mode === "signin" ? "欢迎回来" : "创建你的账号"}</h1>
            <p>
              {mode === "signin"
                ? "登录后继续推进今天最重要的事。"
                : "只需一分钟，开始你的第一个 PDCA 循环。"}
            </p>
          </div>

          <div className="login-tabs" role="tablist" aria-label="登录或注册">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signin"}
              className={`login-tab${mode === "signin" ? " is-active" : ""}`}
              onClick={() => switchMode("signin")}
            >
              登录
            </button>
            {methods.registration && (
              <button
                type="button"
                role="tab"
                aria-selected={mode === "signup"}
                className={`login-tab${mode === "signup" ? " is-active" : ""}`}
                onClick={() => switchMode("signup")}
              >
                创建账号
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
                  <span className="form-label">显示名称</span>
                  <input
                    className="form-input"
                    name="name"
                    autoComplete="name"
                    maxLength={80}
                    placeholder="团队里如何称呼你"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
              )}
              <label className="form-field">
                <span className="form-label">邮箱</span>
                <input
                  className="form-input"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label className="form-field">
                <span className="form-label">密码</span>
                <input
                  className="form-input"
                  name="password"
                  type="password"
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  required
                  minLength={mode === "signup" ? 10 : undefined}
                  maxLength={128}
                  placeholder={mode === "signup" ? "至少 10 个字符" : "输入密码"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              <button className="btn btn--primary login-submit" type="submit" disabled={busy}>
                {busy ? "请稍候…" : mode === "signin" ? "登录" : "注册并进入工作台"}
              </button>
            </form>
          )}

          {methods.github && (
            <>
              <div className="login-divider">
                <span>或</span>
              </div>
              <button
                className="btn login-github"
                type="button"
                disabled={busy}
                onClick={() => void loginWithGithub()}
              >
                <Icon name="github" /> 使用 GitHub 登录
              </button>
            </>
          )}

          <p className="login-note">
            {mode === "signin"
              ? "首次登录后会自动创建一个私有项目。当前未启用邮件找回密码，请妥善保存密码。"
              : "平台管理员由安装流程创建；新用户注册后可通过邀请加入项目。注册即表示你同意只访问自己有权访问的数据。"}
          </p>
        </div>
      </div>
    </div>
  );
}
