import { useState, type FormEvent } from "react";
import { completeSetup, testSetupDatabase, type SetupDatabaseInput } from "../../api/setup";
import { Icon } from "../../lib/ui";

type Engine = "pglite" | "postgresql";
type Busy = "test" | "apply" | null;

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : "操作失败，请重试";
}

/** First-run database installer, served only while the Linux server has no configuration yet. */
export function SetupPage({ onConfigured }: { onConfigured: () => void }) {
  const [engine, setEngine] = useState<Engine>("pglite");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function selection(): SetupDatabaseInput {
    return engine === "postgresql" ? { type: "postgresql", url: url.trim() } : { type: "pglite" };
  }

  function choose(next: Engine): void {
    if (busy) return;
    setEngine(next);
    setError(null);
    setNotice(null);
  }

  async function handleTest(): Promise<void> {
    setError(null);
    setNotice(null);
    if (engine === "postgresql" && !url.trim()) {
      setError("请输入 PostgreSQL 连接串");
      return;
    }
    setBusy("test");
    try {
      setNotice(await testSetupDatabase(selection()));
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setBusy(null);
    }
  }

  async function handleApply(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (engine === "postgresql" && !url.trim()) {
      setError("请输入 PostgreSQL 连接串");
      return;
    }
    setBusy("apply");
    try {
      await completeSetup(selection());
      setNotice("初始化完成，正在进入登录页…");
      onConfigured();
    } catch (cause) {
      setError(describeError(cause));
      setBusy(null);
    }
  }

  return (
    <div className="setup-screen">
      <div className="setup-shell">
        <header className="setup-head">
          <span className="setup-head__icon" aria-hidden="true">
            <Icon name="target" />
          </span>
          <div className="setup-head__copy">
            <div className="eyebrow">首次运行 · SETUP</div>
            <h1>选择数据库，开始你的 PDCA 工作台</h1>
            <p>检测到这是全新部署的服务器。数据库只需在首次安装时设置一次，完成后即可通过浏览器使用。</p>
          </div>
        </header>

        <div className="setup-body">
          <form className="setup-form" onSubmit={(event) => void handleApply(event)} noValidate>
            <fieldset className="setup-fieldset" disabled={busy !== null}>
              <legend className="setup-legend">选择数据库</legend>
              <div className="setup-options" role="radiogroup" aria-label="数据库类型">
                <label className={`setup-option${engine === "pglite" ? " is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="database-engine"
                    value="pglite"
                    checked={engine === "pglite"}
                    onChange={() => choose("pglite")}
                  />
                  <span className="setup-option__icon" aria-hidden="true">
                    <Icon name="database" />
                  </span>
                  <span className="setup-option__copy">
                    <strong>
                      内置数据库 <em>PGlite</em>
                      <span className="setup-option__badge">默认</span>
                    </strong>
                    <small>零配置，数据保存在服务器本地目录。适合单人或小团队，不需要额外安装数据库。</small>
                  </span>
                  <span className="setup-option__tick" aria-hidden="true">
                    <Icon name="check" />
                  </span>
                </label>

                <label className={`setup-option${engine === "postgresql" ? " is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="database-engine"
                    value="postgresql"
                    checked={engine === "postgresql"}
                    onChange={() => choose("postgresql")}
                  />
                  <span className="setup-option__icon" aria-hidden="true">
                    <Icon name="server" />
                  </span>
                  <span className="setup-option__copy">
                    <strong>
                      外部 <em>PostgreSQL</em>
                      <span className="setup-option__badge setup-option__badge--soft">团队</span>
                    </strong>
                    <small>使用已有的 PostgreSQL 数据库，适合需要更高并发或多实例的团队部署。</small>
                  </span>
                  <span className="setup-option__tick" aria-hidden="true">
                    <Icon name="check" />
                  </span>
                </label>
              </div>
            </fieldset>

            {engine === "postgresql" && (
              <div className="setup-postgres">
                <label className="form-label" htmlFor="setup-postgres-url">
                  PostgreSQL 连接串
                </label>
                <input
                  id="setup-postgres-url"
                  className="form-input setup-url"
                  name="postgres-url"
                  type="text"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="postgresql://pdca:密码@127.0.0.1:5432/pdca"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={busy !== null}
                />
                <p className="form-hint">
                  格式：<code>postgresql://用户名:密码@主机:端口/数据库名</code>。请先创建数据库，账号需要建表权限；
                  保存时会自动执行迁移。使用 Docker Compose 时，主机填写数据库服务名（例如 <code>db</code>）。
                </p>
              </div>
            )}

            {error && (
              <div className="form-error setup-message" role="alert">
                <Icon name="x" />
                <span>{error}</span>
              </div>
            )}
            {notice && (
              <div className="setup-message setup-message--ok" role="status">
                <Icon name="check-circle" />
                <span>{notice}</span>
              </div>
            )}

            <div className="setup-actions">
              {engine === "postgresql" && (
                <button className="btn" type="button" disabled={busy !== null} onClick={() => void handleTest()}>
                  {busy === "test" ? "正在测试…" : "测试连接"}
                </button>
              )}
              <button className="btn btn--primary" type="submit" disabled={busy !== null}>
                {busy === "apply" ? "正在初始化数据库…" : "保存并开始使用"}
              </button>
            </div>
          </form>

          <div className="setup-note">
            <Icon name="check-circle" />
            <span>
              初始化只需一次：服务会创建表结构并保存数据库配置。完成后请创建第一个账号，首位注册用户会自动成为平台管理员。
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
