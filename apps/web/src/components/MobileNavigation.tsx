import * as Dialog from "@radix-ui/react-dialog";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Drawer, Icon } from "../lib/ui";
import { SidebarContent } from "./SidebarContent";

const MOBILE_LINKS = [
  { to: "/today", labelKey: "shell.nav.today", icon: "home" },
  { to: "/objectives", labelKey: "shell.nav.objectives", icon: "target" },
  { to: "/tasks", labelKey: "shell.nav.tasks", icon: "tasks" },
  { to: "/weekly", labelKey: "shell.nav.weekly", icon: "calendar" },
] as const;

export function MobileMenuButton({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      className="icon-button mobile-menu-button"
      type="button"
      aria-label={t("shell.mobile.open")}
      title={t("shell.mobile.open")}
      onClick={onOpen}
    >
      <span className="mobile-menu-bars" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </button>
  );
}

export function MobileNavDrawer({
  open,
  onClose,
  onNewProject,
  onSettings,
  onSignOut,
}: {
  open: boolean;
  onClose: () => void;
  onNewProject: () => void;
  onSettings: () => void;
  onSignOut: () => void;
}) {
  const { t } = useTranslation();
  if (!open) return null;
  return (
    <Drawer
      onClose={onClose}
      titleId="mobile-nav-title"
      className="sidebar mobile-sidebar"
      overlayClassName="drawer-overlay mobile-nav-overlay"
    >
      <Dialog.Title id="mobile-nav-title" className="sr-only">
        {t("shell.mobile.title")}
      </Dialog.Title>
      <button
        className="icon-button mobile-nav-close"
        type="button"
        aria-label={t("shell.mobile.close")}
        title={t("shell.mobile.close")}
        onClick={onClose}
      >
        <Icon name="x" />
      </button>
      <SidebarContent
        onNewProject={() => {
          onClose();
          onNewProject();
        }}
        onSettings={() => {
          onClose();
          onSettings();
        }}
        onNavigate={onClose}
        onSignOut={() => {
          onClose();
          onSignOut();
        }}
      />
    </Drawer>
  );
}

export function MobileTabs({ onMore }: { onMore: () => void }) {
  const { t } = useTranslation();
  const tabClass = ({ isActive }: { isActive: boolean }) =>
    `mobile-tab${isActive ? " is-active" : ""}`;
  return (
    <nav className="mobile-tabs" aria-label={t("shell.mobile.nav")}>
      {MOBILE_LINKS.map((link) => (
        <NavLink key={link.to} to={link.to} className={tabClass}>
          <Icon name={link.icon} />
          <span>{t(link.labelKey)}</span>
        </NavLink>
      ))}
      <button
        className="mobile-tab"
        type="button"
        aria-label={t("shell.mobile.moreAria")}
        onClick={onMore}
      >
        <Icon name="more" />
        <span>{t("shell.mobile.more")}</span>
      </button>
    </nav>
  );
}
