import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { SupportedLocale } from "@pdca/shared";
import { useAuth } from "../lib/auth";
import { useProject } from "../lib/project";
import { useRuntime } from "../lib/runtime";
import { useToast } from "../lib/toast";
import { quitDesktopApp } from "../lib/desktop";
import { Avatar, Icon } from "../lib/ui";
import { DesktopSettingsDialog } from "./DesktopSettingsDialog";

/**
 * Account menu in the sidebar footer. Language lives here (like Slack/Notion/Linear
 * account preferences), not as a persistent select in the navigation chrome.
 */
export function ProfileMenu({ onSignOut }: { onSignOut: () => void }) {
  const { t, i18n } = useTranslation();
  const { user, changeLocale } = useAuth();
  const { currentProject } = useProject();
  const { desktop } = useRuntime();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const current: SupportedLocale = i18n.resolvedLanguage === "zh-CN" ? "zh-CN" : "en";

  async function choose(next: SupportedLocale): Promise<void> {
    if (next === current || pending) return;
    setPending(true);
    try {
      const message = await changeLocale(next);
      if (message) toast.showToast(message);
    } finally {
      setPending(false);
    }
  }

  async function quitDesktop(): Promise<void> {
    try {
      await quitDesktopApp();
    } catch {
      toast.showToast(t("shell.desktopSettings.quitFailed"));
    }
  }

  return (
    <>
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild>
          <button
            className="profile profile-trigger"
            type="button"
            aria-label={t("shell.profile.menuAria")}
          >
            <Avatar actor={user ? { id: user.id, name: user.name, email: user.email } : null} />
            <span className="profile-copy">
              <strong>{user?.name ?? t("shell.profile.signedOut")}</strong>
              <small>{currentProject ? t(`role.${currentProject.role}`) : "—"}</small>
            </span>
            <Icon name="chevron-down" />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="project-menu profile-menu"
            side="top"
            align="start"
            sideOffset={8}
            collisionPadding={8}
          >
            <DropdownMenu.Label className="profile-menu__identity">
              <strong>{user?.name ?? t("shell.profile.signedOut")}</strong>
              {user?.email && <small>{user.email}</small>}
            </DropdownMenu.Label>
            <DropdownMenu.Separator className="project-menu__divider" />
            <DropdownMenu.Label className="profile-menu__caption">
              {t("language.label")}
            </DropdownMenu.Label>
            <DropdownMenu.RadioGroup
              value={current}
              aria-label={t("language.label")}
              onValueChange={(value) => void choose(value as SupportedLocale)}
            >
              <DropdownMenu.RadioItem
                value="zh-CN"
                className="profile-menu__item"
                disabled={pending}
              >
                <span className="profile-menu__check" aria-hidden="true">
                  {current === "zh-CN" && <Icon name="check" />}
                </span>
                <span className="profile-menu__label">{t("language.zhCN")}</span>
              </DropdownMenu.RadioItem>
              <DropdownMenu.RadioItem value="en" className="profile-menu__item" disabled={pending}>
                <span className="profile-menu__check" aria-hidden="true">
                  {current === "en" && <Icon name="check" />}
                </span>
                <span className="profile-menu__label">{t("language.en")}</span>
              </DropdownMenu.RadioItem>
            </DropdownMenu.RadioGroup>
            {desktop ? (
              <>
                <DropdownMenu.Separator className="project-menu__divider" />
                <DropdownMenu.Item
                  className="profile-menu__item"
                  onSelect={() => setSettingsOpen(true)}
                >
                  <span
                    className="profile-menu__check profile-menu__check--plain"
                    aria-hidden="true"
                  >
                    <Icon name="folder" />
                  </span>
                  <span className="profile-menu__label">{t("shell.desktopSettings.menu")}</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="profile-menu__item"
                  onSelect={() => void quitDesktop()}
                >
                  <span
                    className="profile-menu__check profile-menu__check--plain"
                    aria-hidden="true"
                  >
                    <Icon name="log-out" />
                  </span>
                  <span className="profile-menu__label">{t("shell.desktopSettings.quit")}</span>
                </DropdownMenu.Item>
              </>
            ) : (
              <>
                <DropdownMenu.Separator className="project-menu__divider" />
                <DropdownMenu.Item className="profile-menu__item" onSelect={onSignOut}>
                  <span
                    className="profile-menu__check profile-menu__check--plain"
                    aria-hidden="true"
                  >
                    <Icon name="log-out" />
                  </span>
                  <span className="profile-menu__label">{t("shell.profile.signOut")}</span>
                </DropdownMenu.Item>
              </>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {settingsOpen && <DesktopSettingsDialog onClose={() => setSettingsOpen(false)} />}
    </>
  );
}
