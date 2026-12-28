import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./lib/auth";
import { useProject } from "./lib/project";
import { isProjectIndependentRoute } from "./lib/project-route";
import { useToast } from "./lib/toast";
import { ErrorPanel, Icon } from "./lib/ui";
import { CreateProjectDialog, ProjectSettingsDialog } from "./components/ProjectDialog";
import { ReminderBell } from "./components/ReminderBell";
import { SidebarContent } from "./components/SidebarContent";
import { MobileMenuButton, MobileNavDrawer, MobileTabs } from "./components/MobileNavigation";
import { JoinPage } from "./features/access/JoinPage";
import { TransferPage } from "./features/access/TransferPage";
import { TodayPage } from "./features/today/TodayPage";
import { ObjectivesPage } from "./features/objectives/ObjectivesPage";
import { ObjectiveDetailPage } from "./features/objectives/ObjectiveDetailPage";
import { WorkItemsPage } from "./features/work/WorkItemsPage";
import { WeeklyPage } from "./features/weekly/WeeklyPage";
import { AdminPage } from "./features/admin/AdminPage";

type ProjectDialogState = { kind: "new" } | { kind: "settings" } | null;

export function Shell() {
  const { user, signOutOf } = useAuth();
  const project = useProject();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const [dialog, setDialog] = useState<ProjectDialogState>(null);
  const [search, setSearch] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role='dialog']"))
        return;
      // 弹层打开时焦点必须留在弹层内，全局搜索快捷键不能把焦点抢到背景。
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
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

  async function handleSignOut(): Promise<void> {
    const message = await signOutOf();
    if (message) toast.showToast(message);
  }

  function openNewProject(): void {
    setDialog({ kind: "new" });
  }

  function openProjectSettings(): void {
    if (project.currentProject) setDialog({ kind: "settings" });
  }

  const independentRoute = isProjectIndependentRoute(location.pathname);
  if (project.isLoading && !independentRoute) return <div className="boot">正在载入项目…</div>;
  if (project.error && !independentRoute) {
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

  function projectPage(page: ReactNode): ReactNode {
    if (current) return page;
    return (
      <div className="page">
        <div className="card empty-panel">
          <strong>还没有项目</strong>
          项目是协作和权限的边界。先创建一个项目，再开始第一个 PDCA 循环。
          <div style={{ marginTop: 14 }}>
            <button className="btn btn--primary" type="button" onClick={openNewProject}>
              <Icon name="plus" /> 新建项目
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <SidebarContent
          onNewProject={openNewProject}
          onSettings={openProjectSettings}
          onSignOut={() => void handleSignOut()}
        />
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <MobileMenuButton onOpen={() => setMobileNavOpen(true)} />
            <div className="breadcrumbs">
              <span>工作台</span>
              <span className="sep">/</span>
              <span className="current">{breadcrumbCurrent}</span>
            </div>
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
          <Routes>
            <Route path="/" element={<Navigate to="/today" replace />} />
            <Route path="/today" element={projectPage(<TodayPage />)} />
            <Route path="/objectives" element={projectPage(<ObjectivesPage />)} />
            <Route path="/objectives/:id" element={projectPage(<ObjectiveDetailPage />)} />
            <Route path="/tasks" element={projectPage(<WorkItemsPage />)} />
            <Route path="/weekly" element={projectPage(<WeeklyPage />)} />
            {/* 邀请、所有权转移与平台管理不依赖当前项目，即使项目列表为空也必须可达。 */}
            <Route path="/join" element={<JoinPage />} />
            <Route path="/transfer" element={<TransferPage />} />
            <Route
              path="/admin"
              element={user?.role === "admin" ? <AdminPage /> : <Navigate to="/today" replace />}
            />
            <Route path="*" element={<Navigate to="/today" replace />} />
          </Routes>
        </main>
      </div>

      <MobileTabs onMore={() => setMobileNavOpen(true)} />
      <MobileNavDrawer
        open={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        onNewProject={openNewProject}
        onSettings={openProjectSettings}
        onSignOut={() => void handleSignOut()}
      />

      {dialog?.kind === "new" && <CreateProjectDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === "settings" && <ProjectSettingsDialog onClose={() => setDialog(null)} />}
    </div>
  );
}
