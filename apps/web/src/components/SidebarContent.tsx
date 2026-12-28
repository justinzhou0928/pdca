import { Link, NavLink } from "react-router-dom";
import { ROLE_LABELS } from "@pdca/shared";
import { useAuth } from "../lib/auth";
import { useProject } from "../lib/project";
import { useRuntime } from "../lib/runtime";
import { Avatar, Icon } from "../lib/ui";
import { ProjectSwitcher } from "./ProjectSwitcher";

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
  const { user } = useAuth();
  const { currentProject } = useProject();
  const { desktop } = useRuntime();
  const navClass = ({ isActive }: { isActive: boolean }) =>
    `nav-item${isActive ? " is-active" : ""}`;

  return (
    <>
      <Link className="brand" to="/today" aria-label="PDCA 工作台" onClick={onNavigate}>
        <span className="brand-mark">
          <Icon name="target" />
        </span>
        <span className="brand-copy">
          <strong>PDCA</strong>
          <small>项目工作台</small>
        </span>
      </Link>

      <ProjectSwitcher onNew={onNewProject} onSettings={onSettings} onAfterSelect={onNavigate} />

      <nav className="nav" aria-label="主导航">
        <div className="nav-label">工作台</div>
        <NavLink to="/today" className={navClass} aria-label="今日" onClick={onNavigate}>
          <Icon name="home" />
          <span>今日</span>
        </NavLink>
        <NavLink to="/objectives" className={navClass} aria-label="目标" onClick={onNavigate}>
          <Icon name="target" />
          <span>目标</span>
        </NavLink>
        <NavLink to="/tasks" className={navClass} aria-label="任务" onClick={onNavigate}>
          <Icon name="tasks" />
          <span>任务</span>
        </NavLink>
        <NavLink to="/weekly" className={navClass} aria-label="周检查" onClick={onNavigate}>
          <Icon name="calendar" />
          <span>周检查</span>
        </NavLink>
        {user?.role === "admin" && (
          <>
            <div className="nav-label" style={{ marginTop: 15 }}>
              平台
            </div>
            <NavLink to="/admin" className={navClass} aria-label="平台管理" onClick={onNavigate}>
              <Icon name="settings" />
              <span>平台管理</span>
            </NavLink>
          </>
        )}
      </nav>

      <div className="sidebar-spacer" />
      <div className="sidebar-bottom">
        <div className="profile">
          <Avatar actor={user ? { id: user.id, name: user.name, email: user.email } : null} />
          <span className="profile-copy">
            <strong>{user?.name ?? "未登录"}</strong>
            <small>{currentProject ? ROLE_LABELS[currentProject.role] : "—"}</small>
          </span>
          {!desktop && (
            <button className="link-button profile-logout" type="button" onClick={onSignOut}>
              退出
            </button>
          )}
        </div>
      </div>
    </>
  );
}
