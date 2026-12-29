import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { completeSetup, testSetupDatabase, type SetupDatabaseInput } from "../../api/setup";
import { Icon } from "../../lib/ui";
import { LanguageSwitcher } from "../../components/LanguageSwitcher";
import i18n from "../../i18n";

type Engine = "pglite" | "postgresql";
type Busy = "test" | "apply" | null;

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : i18n.t("errors.unknown");
}

/** Protected first-run installer: database choice, then explicit platform administrator creation. */
export function SetupPage({
  stage,
  onConfigured,
}: {
  stage: "database" | "admin";
  onConfigured: () => void;
}) {
  const { t } = useTranslation();
  const [engine, setEngine] = useState<Engine>("pglite");
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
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

  function validateAdmin(): string | null {
    if (!token.trim()) return t("setup.tokenRequired");
    if (!adminEmail.trim()) return t("setup.adminEmailRequired");
    if (adminPassword.length < 10) return t("setup.adminPasswordMin");
    return null;
  }

  async function handleTest(): Promise<void> {
    setError(null);
    setNotice(null);
    if (!token.trim()) {
      setError(t("setup.tokenRequired"));
      return;
    }
    if (engine === "postgresql" && !url.trim()) {
      setError(t("setup.postgresUrlRequired"));
      return;
    }
    setBusy("test");
    try {
      setNotice(await testSetupDatabase(selection(), token.trim()));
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
    if (stage === "database" && engine === "postgresql" && !url.trim()) {
      setError(t("setup.postgresUrlRequired"));
      return;
    }
    const adminError = validateAdmin();
    if (adminError) {
      setError(adminError);
      return;
    }
    setBusy("apply");
    try {
      await completeSetup(
        {
          ...(stage === "database" ? { database: selection() } : {}),
          admin: {
            name: adminName.trim() || undefined,
            email: adminEmail.trim(),
            password: adminPassword,
          },
        },
        token.trim(),
      );
      setNotice(t("setup.doneNotice"));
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
            <div className="eyebrow">{t("setup.eyebrow")}</div>
            <h1>{stage === "database" ? t("setup.titleDatabase") : t("setup.titleAdmin")}</h1>
            <p>{t("setup.subtitle")}</p>
          </div>
          <LanguageSwitcher className="setup-language" />
        </header>

        <div className="setup-body">
          <form className="setup-form" onSubmit={(event) => void handleApply(event)} noValidate>
            <div className="setup-postgres">
              <label className="form-label" htmlFor="setup-token">
                {t("setup.token")}
              </label>
              <input
                id="setup-token"
                className="form-input"
                name="setup-token"
                type="password"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder={t("setup.tokenPlaceholder")}
                autoComplete="off"
                spellCheck={false}
                disabled={busy !== null}
              />
              <p className="form-hint">{t("setup.tokenHint")}</p>
            </div>

            {stage === "database" && (
              <>
                <fieldset className="setup-fieldset" disabled={busy !== null}>
                  <legend className="setup-legend">{t("setup.databaseLegend")}</legend>
                  <div
                    className="setup-options"
                    role="radiogroup"
                    aria-label={t("setup.databaseLegend")}
                  >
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
                          {t("setup.pgliteTitle")} <em>PGlite</em>
                          <span className="setup-option__badge">{t("setup.pgliteBadge")}</span>
                        </strong>
                        <small>{t("setup.pgliteDescription")}</small>
                      </span>
                      <span className="setup-option__tick" aria-hidden="true">
                        <Icon name="check" />
                      </span>
                    </label>

                    <label
                      className={`setup-option${engine === "postgresql" ? " is-selected" : ""}`}
                    >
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
                          {t("setup.postgresTitle")}
                          <span className="setup-option__badge setup-option__badge--soft">
                            {t("setup.postgresBadge")}
                          </span>
                        </strong>
                        <small>{t("setup.postgresDescription")}</small>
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
                      {t("setup.postgresUrl")}
                    </label>
                    <input
                      id="setup-postgres-url"
                      className="form-input setup-url"
                      name="postgres-url"
                      type="text"
                      value={url}
                      onChange={(event) => setUrl(event.target.value)}
                      placeholder={t("setup.postgresUrlPlaceholder")}
                      autoComplete="off"
                      spellCheck={false}
                      disabled={busy !== null}
                    />
                    <p className="form-hint">{t("setup.postgresUrlHint")}</p>
                  </div>
                )}
              </>
            )}

            <fieldset className="setup-fieldset" disabled={busy !== null}>
              <legend className="setup-legend">{t("setup.adminLegend")}</legend>
              <div className="setup-postgres">
                <label className="form-label" htmlFor="setup-admin-name">
                  {t("setup.adminName")}
                </label>
                <input
                  id="setup-admin-name"
                  className="form-input"
                  type="text"
                  value={adminName}
                  onChange={(event) => setAdminName(event.target.value)}
                  placeholder={t("setup.adminNamePlaceholder")}
                  autoComplete="name"
                  disabled={busy !== null}
                />
              </div>
              <div className="setup-postgres">
                <label className="form-label" htmlFor="setup-admin-email">
                  {t("setup.adminEmail")}
                </label>
                <input
                  id="setup-admin-email"
                  className="form-input"
                  type="email"
                  value={adminEmail}
                  onChange={(event) => setAdminEmail(event.target.value)}
                  placeholder={t("setup.adminEmailPlaceholder")}
                  autoComplete="username"
                  disabled={busy !== null}
                />
              </div>
              <div className="setup-postgres">
                <label className="form-label" htmlFor="setup-admin-password">
                  {t("setup.adminPassword")}
                </label>
                <input
                  id="setup-admin-password"
                  className="form-input"
                  type="password"
                  value={adminPassword}
                  onChange={(event) => setAdminPassword(event.target.value)}
                  placeholder={t("setup.adminPasswordPlaceholder")}
                  autoComplete="new-password"
                  disabled={busy !== null}
                />
              </div>
            </fieldset>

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
              {stage === "database" && engine === "postgresql" && (
                <button
                  className="btn"
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleTest()}
                >
                  {busy === "test" ? t("setup.testing") : t("setup.testConnection")}
                </button>
              )}
              <button className="btn btn--primary" type="submit" disabled={busy !== null}>
                {busy === "apply"
                  ? t("setup.initializing")
                  : stage === "database"
                    ? t("setup.saveAndCreate")
                    : t("setup.createAndContinue")}
              </button>
            </div>
          </form>

          <div className="setup-note">
            <Icon name="check-circle" />
            <span>{t("setup.footnote")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
