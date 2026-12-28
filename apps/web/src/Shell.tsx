import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, NavLink, Route, Routes, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ROLE_LABELS, type ProjectSummary } from "@pdca/shared";
import { useAuth } from "./lib/auth";
import { useProject } from "./lib/project";
import { Avatar, ErrorPanel, Icon } from "./lib/ui";
import { ProjectSwitcher } from "./components/ProjectSwitcher";
import { CreateProjectDialog, ProjectSettingsDialog } from "./components/ProjectDialog";
import { ReminderBell } from "./components/ReminderBell";
import { JoinPage } from "./features/access/JoinPage";
import { TodayPage } from "./features/today/TodayPage";
import { ObjectivesPage } from "./features/objectives/ObjectivesPage";
import { ObjectiveDetailPage } from "./features/objectives/ObjectiveDetailPage";
import { WorkItemsPage } from "./features/work/WorkItemsPage";
import { WeeklyPage } from "./features/weekly/WeeklyPage";
import { AdminPage } from "./features/admin/AdminPage";

type ProjectDialogState =
  | { kind: "new" }
  | { kind: "settings"; project: ProjectSummary }
  | null;

/** The offline desktop shell signs in with a machine-generated local account, so it has no logout action. */
const IS_DESKTOP_APP = typeof navigator !== "undefined" && /Electron/i.test(navigator.userAgent);

export function Shell() {
  const { user, signOutOf } = useAuth();
  const project = useProject();
  const location = useLocation();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<ProjectDialogState>(null);
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      searchRef.current?.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  function submitSearch(event: FormEvent): void {
    event.preventDefault();
    const term = search.trim();
    navigate(term ? `/objectives?q=${encodeURIComponent(term)}` : "/objectives");
  }

  if (project.isLoading) return <div className="boot">正在载入项目…</div>;
  if (project.error) {
    return (
      <div className="boot">
        <ErrorPanel
          message={`项目加载失败：${project.error}`}
          onRetry={() => void project.refreshProjects()}
        />
      </div>
    );
  }

  const current = project.currentProject;
  const breadcrumbCurrent = location.pathname.startsWith("/objectives")
    ? "目标"
    : location.pathname.startsWith("/tasks")
      ? "任务"
      : location.pathname.startsWith("/weekly")
        ? "周检查"
        : location.pathname.startsWith("/join")
          ? "接受邀请"
        : location.pathname.startsWith("/admin")
          ? "平台管理"
        : "今日";

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `nav-item${isActive ? " is-active" : ""}`;

  function content() {
    if (!current) {
      return (
        <div className="page">
          <div className="card empty-panel">
            <strong>还没有项目</strong>
            项目是协作和权限的边界。先创建一个项目，再开始第一个 PDCA 循环。
            <div style={{ marginTop: 14 }}>
              <button className="btn btn--primary" type="button" onClick={() => setDialog({ kind: "new" })}>
                <Icon name="plus" /> 新建项目
              </button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <Routes>
        <Route path="/" element={<Navigate to="/today" replace />} />
        <Route path="/today" element={<TodayPage />} />
        <Route path="/objectives" element={<ObjectivesPage />} />
        <Route path="/objectives/:id" element={<ObjectiveDetailPage />} />
        <Route path="/tasks" element={<WorkItemsPage />} />
        <Route path="/weekly" element={<WeeklyPage />} />
        <Route path="/join" element={<JoinPage />} />
        <Route
          path="/admin"
          element={user?.role === "admin" ? <AdminPage /> : <Navigate to="/today" replace />}
        />
        <Route path="*" element={<Navigate to="/today" replace />} />
      </Routes>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand" to="/today" aria-label="PDCA 工作台">
          <span className="brand-mark"><Icon name="target" /></span>
          <span className="brand-copy"><strong>PDCA</strong><small>项目工作台</small></span>
        </Link>

        <ProjectSwitcher
          onNew={() => setDialog({ kind: "new" })}
          onSettings={() => current && setDialog({ kind: "settings", project: current })}
        />

        <nav className="nav" aria-label="主导航">
          <div className="nav-label">工作台</div>
          <NavLink to="/today" className={navClass}><Icon name="home" /><span>今日</span></NavLink>
          <NavLink to="/objectives" className={navClass}><Icon name="target" /><span>目标</span></NavLink>
          <NavLink to="/tasks" className={navClass}><Icon name="tasks" /><span>任务</span></NavLink>
          <NavLink to="/weekly" className={navClass}><Icon name="calendar" /><span>周检查</span></NavLink>
          {user?.role === "admin" && (
            <>
              <div className="nav-label" style={{ marginTop: 15 }}>平台</div>
              <NavLink to="/admin" className={navClass}><Icon name="settings" /><span>平台管理</span></NavLink>
            </>
          )}
        </nav>

        <div className="sidebar-spacer" />
        <div className="sidebar-bottom">
          <div className="profile">
            <Avatar actor={user ? { id: user.id, name: user.name, email: user.email } : null} />
            <span className="profile-copy">
              <strong>{user?.name ?? "未登录"}</strong>
              <small>{current ? ROLE_LABELS[current.role] : "—"}</small>
            </span>
            {!IS_DESKTOP_APP && (
              <button className="link-button profile-logout" type="button" onClick={() => void signOutOf()}>
                退出
              </button>
            )}
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>工作台</span><span className="sep">/</span><span className="current">{breadcrumbCurrent}</span>
          </div>
          <div className="topbar-actions">
            <form className="top-search" onSubmit={submitSearch}>
              <Icon name="search" />
              <input
                ref={searchRef}
                aria-label="搜索目标"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索目标、任务、动态"
              />
              <kbd>/</kbd>
            </form>
            <ReminderBell />
          </div>
        </header>
        <main id="main" className={`main${location.pathname === "/today" ? " main--today" : ""}`}>
          {content()}
        </main>
      </div>

      {dialog?.kind === "new" && <CreateProjectDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === "settings" && (
        <ProjectSettingsDialog project={dialog.project} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}
