import { Link, NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../lib/auth";
import { Icon } from "../lib/ui";
import { ProjectSwitcher } from "./ProjectSwitcher";
import { ProfileMenu } from "./ProfileMenu";

export function SidebarContent({
  onNewProject,
  onSettings,
  onNavigate,
  onSignOut,
}: {
  onNewProject: () => void;
  onSettings: () => void;
  onNavigate?: () => void;
  onSignOut: () => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navClass = ({ isActive }: { isActive: boolean }) =>
    `nav-item${isActive ? " is-active" : ""}`;

  return (
    <>
      <Link className="brand" to="/today" aria-label={t("shell.brand.aria")} onClick={onNavigate}>
        <span className="brand-mark">
          <Icon name="target" />
        </span>
        <span className="brand-copy">
          <strong>{t("app.name")}</strong>
          <small>{t("app.tagline")}</small>
        </span>
      </Link>

      <ProjectSwitcher onNew={onNewProject} onSettings={onSettings} onAfterSelect={onNavigate} />

      <nav className="nav" aria-label={t("shell.nav.aria")}>
        <div className="nav-label">{t("shell.nav.label")}</div>
        <NavLink
          to="/today"
          className={navClass}
          aria-label={t("shell.nav.today")}
          onClick={onNavigate}
        >
          <Icon name="home" />
          <span>{t("shell.nav.today")}</span>
        </NavLink>
        <NavLink
          to="/objectives"
          className={navClass}
          aria-label={t("shell.nav.objectives")}
          onClick={onNavigate}
        >
          <Icon name="target" />
          <span>{t("shell.nav.objectives")}</span>
        </NavLink>
        <NavLink
          to="/tasks"
          className={navClass}
          aria-label={t("shell.nav.tasks")}
          onClick={onNavigate}
        >
          <Icon name="tasks" />
          <span>{t("shell.nav.tasks")}</span>
        </NavLink>
        <NavLink
          to="/weekly"
          className={navClass}
          aria-label={t("shell.nav.weekly")}
          onClick={onNavigate}
        >
          <Icon name="calendar" />
          <span>{t("shell.nav.weekly")}</span>
        </NavLink>
        {user?.role === "admin" && (
          <>
            <div className="nav-label" style={{ marginTop: 15 }}>
              {t("shell.nav.platform")}
            </div>
            <NavLink
              to="/admin"
              className={navClass}
              aria-label={t("shell.nav.admin")}
              onClick={onNavigate}
            >
              <Icon name="settings" />
              <span>{t("shell.nav.admin")}</span>
            </NavLink>
          </>
        )}
      </nav>

      <div className="sidebar-spacer" />
      <div className="sidebar-bottom">
        <ProfileMenu onSignOut={onSignOut} />
      </div>
    </>
  );
}
