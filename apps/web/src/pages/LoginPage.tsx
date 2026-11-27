import { useState, type FormEvent, type KeyboardEvent } from "react";
import { useAuth } from "../lib/auth";
import { WheelMark } from "../components/WheelMark";

export function LoginPage() {
  const { signInWith } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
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

  function updateCapsLock(event: KeyboardEvent<HTMLInputElement>): void {
    setCapsLock(event.getModifierState("CapsLock"));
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
              placeholder="name@example.com"
              autoFocus
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor="login-password">
              密码
            </label>
            <div className="login__password">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={updateCapsLock}
                onKeyUp={updateCapsLock}
                autoComplete="current-password"
                placeholder="请输入密码"
              />
              <button
                type="button"
                className="login__toggle"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "隐藏密码" : "显示密码"}
              >
                {showPassword ? "隐藏" : "显示"}
              </button>
            </div>
            {capsLock && <p className="hint">大写锁定已开启</p>}
          </div>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="btn btn--solid" disabled={busy}>
            {busy ? "登录中" : "登录"}
          </button>
        </form>

        <p className="page__note">账号由管理员创建，不支持自助注册；忘记密码请联系管理员重置。</p>
      </div>
    </div>
  );
}