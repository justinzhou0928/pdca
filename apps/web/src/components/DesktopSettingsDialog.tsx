import { useState } from "react";
import { useTranslation } from "react-i18next";
import { openLocalFolder } from "../lib/desktop";
import { useRuntime } from "../lib/runtime";
import { useToast } from "../lib/toast";
import { Icon, Modal } from "../lib/ui";

/** Desktop-only local data, backup and about information. Web has no local data folders. */
export function DesktopSettingsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { dataDir, logDir } = useRuntime();
  const toast = useToast();
  const [opening, setOpening] = useState<string | null>(null);

  async function openFolder(path: string): Promise<void> {
    if (!path || opening) return;
    setOpening(path);
    try {
      await openLocalFolder(path);
    } catch {
      toast.showToast(t("shell.desktopSettings.data.openFailed"));
    } finally {
      setOpening(null);
    }
  }

  const folders = [
    { key: "dataDir", label: t("shell.desktopSettings.data.dataDir"), path: dataDir },
    { key: "logDir", label: t("shell.desktopSettings.data.logDir"), path: logDir },
  ].filter((item): item is { key: string; label: string; path: string } => Boolean(item.path));

  return (
    <Modal
      title={t("shell.desktopSettings.title")}
      subtitle={t("shell.desktopSettings.subtitle")}
      onClose={onClose}
      footer={
        <button className="btn" type="button" onClick={onClose}>
          {t("common.close")}
        </button>
      }
    >
      <div className="desktop-settings">
        <section className="settings-section">
          <h3 className="settings-section__title">{t("shell.desktopSettings.data.title")}</h3>
          <p className="form-hint">{t("shell.desktopSettings.data.body")}</p>
          {folders.length > 0 ? (
            <div className="desktop-settings__paths">
              {folders.map((item) => (
                <div key={item.key} className="desktop-settings__row">
                  <div>
                    <span className="form-label">{item.label}</span>
                    <code>{item.path}</code>
                  </div>
                  <button
                    className="btn btn--small"
                    type="button"
                    disabled={opening !== null}
                    onClick={() => void openFolder(item.path)}
                  >
                    <Icon name="folder" /> {t("shell.desktopSettings.data.open")}
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </section>
        <section className="settings-section">
          <h3 className="settings-section__title">{t("shell.desktopSettings.backup.title")}</h3>
          <p className="form-hint">{t("shell.desktopSettings.backup.body")}</p>
          <p className="form-hint">{t("shell.desktopSettings.backup.quitHint")}</p>
        </section>
        <section className="settings-section">
          <h3 className="settings-section__title">{t("shell.desktopSettings.about.title")}</h3>
          <p className="form-hint">{t("shell.desktopSettings.about.body")}</p>
          <p className="form-hint">{t("shell.desktopSettings.about.offline")}</p>
        </section>
      </div>
    </Modal>
  );
}
