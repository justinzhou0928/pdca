import { useState, type FormEvent } from "react";
import { useAuth } from "../lib/auth";
import { WheelMark } from "../components/WheelMark";

export function LoginPage() {
  const { signInWith } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError("请输入邮箱和密码");
      return;
    }
    setBusy(true);
    const message = await signInWith(email.trim(), password);
    setBusy(false);
    setError(message);
  }

  return (
    <div className="login">
      <div className="login__card">
        <div className="wordmark">
          <WheelMark active={-1} size={40} />
          <span className="wordmark__name">PDCA</span>
          <span className="wordmark__sub">登录个人工作台</span>
        </div>

        <form className="login__form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <label className="field__label" htmlFor="login-email">
              邮箱
            </label>
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              placeholder="you@example.com"
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor="login-password">
              密码
            </label>
            <input
              id="login-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="••••••••"
            />
          </div>

          {error && <p className="error">{error}</p>}

          <button type="submit" className="btn btn--solid" disabled={busy}>
            {busy ? "登录中" : "登录"}
          </button>
        </form>

        <p className="page__note">账号由管理员创建，不支持自助注册。</p>
      </div>
    </div>
  );
}
