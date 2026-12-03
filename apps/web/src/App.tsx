import { useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, Link, useLocation, useNavigate } from "react-router-dom";
import { Layout, Menu, Breadcrumb, Button, Tooltip, theme, Empty, Spin } from "antd";
import type { MenuProps } from "antd";
import {
  BarChartOutlined,
  CalendarOutlined,
  DownloadOutlined,
  ExperimentOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import isoWeek from "dayjs/plugin/isoWeek.js";
import { api, downloadExport } from "./api/client";
import { setCurrentProjectId } from "./api/client";
import { projectsApi, type ProjectSummary } from "./api/projects";
import { MobileTabs } from "./components/MobileTabs";
import { ProjectDialog } from "./components/ProjectDialog";
import { ProjectSwitcher } from "./components/ProjectSwitcher";
import { QuickAddDialog } from "./components/QuickAddDialog";
import { WheelMark } from "./components/WheelMark";
import { TodayPage } from "./pages/TodayPage";
import { ItemsPage } from "./pages/ItemsPage";
import { ItemDetailPage } from "./pages/ItemDetailPage";
import { WeeklyPage } from "./pages/WeeklyPage";
import { ActionsPage } from "./pages/ActionsPage";
import { LoginPage } from "./pages/LoginPage";
import { AdminPage } from "./pages/AdminPage";
import { WEEKDAYS, getPageTitle } from "./lib/format";
import { useAuth } from "./lib/auth";

dayjs.extend(isoWeek);

const { Sider, Header, Content } = Layout;
const COLLAPSE_KEY = "pdca.nav.collapsed";

function UserMenu() {
  const { user, signOutOf } = useAuth();
  if (!user) return null;

  return (
    <span className="user-menu">
      <span className="user-menu__name" title={user.email}>
        {user.name}
      </span>
      <Button type="text" size="small" onClick={() => void signOutOf()}>
        退出
      </Button>
    </span>
  );
}

function Shell() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [quickOpen, setQuickOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const [currentProject, setCurrentProject] = useState<ProjectSummary | null>(null);
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [dialogProject, setDialogProject] = useState<ProjectSummary | null>(null);
  const stages = useQuery({
    queryKey: ["dashboard", "stages", currentProject?.id],
    queryFn: api.stages,
    enabled: !!user && !!currentProject,
  });
  const projects = useQuery({ queryKey: ["projects"], queryFn: projectsApi.list, enabled: !!user });
  const { token } = theme.useToken();

  useEffect(() => {
    const list = projects.data;
    if (!list) return;
    setCurrentProject((previous) => {
      const saved = localStorage.getItem("pdca.project.id");
      const next = previous
        ? list.find((item) => item.id === previous.id) ?? null
        : list.find((item) => item.id === saved) ?? list[0] ?? null;
      return next;
    });
  }, [projects.data]);

  setCurrentProjectId(currentProject?.id ?? null);

  function switchProject(projectId: string): void {
    const next = projects.data?.find((item) => item.id === projectId) ?? null;
    setCurrentProject(next);
    setCurrentProjectId(next?.id ?? null);
    if (next) localStorage.setItem("pdca.project.id", next.id);
    void queryClient.invalidateQueries();
  }

  function openProjectDialog(project: ProjectSummary | null): void {
    setDialogProject(project);
    setProjectDialogOpen(true);
  }

  async function handleProjectChanged(project: ProjectSummary): Promise<void> {
    await projects.refetch();
    setCurrentProject(project);
    localStorage.setItem("pdca.project.id", project.id);
    setCurrentProjectId(project.id);
    void queryClient.invalidateQueries();
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        setQuickOpen(true);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const selectedKey = location.pathname.startsWith("/items")
    ? "/items"
    : location.pathname.startsWith("/act")
      ? "/act"
      : location.pathname.startsWith("/weekly")
        ? "/weekly"
        : location.pathname.startsWith("/admin")
          ? "/admin"
        : "/today";

  async function handleExport(): Promise<void> {
    await downloadExport();
  }

  const itemsBadge = (stages.data?.plan ?? 0) + (stages.data?.doing ?? 0);
  const actionsBadge = stages.data?.actionsOpen ?? 0;

  const items: MenuProps["items"] = [
    {
      type: "group",
      label: "工作台",
      children: [
        {
          key: "/today",
          icon: <CalendarOutlined />,
          label: <Link to="/today">今日总览</Link>,
        },
        {
          key: "/items",
          icon: <UnorderedListOutlined />,
          label: (
            <span className="nav-label">
              <Link to="/items">全部事项</Link>
              {itemsBadge > 0 && (
                <span aria-hidden="true" className="nav-count">
                  {itemsBadge}
                </span>
              )}
            </span>
          ),
        },
        {
          key: "/act",
          icon: <ExperimentOutlined />,
          label: (
            <span className="nav-label">
              <Link to="/act">改进项</Link>
              {actionsBadge > 0 && (
                <span aria-hidden="true" className="nav-count nav-count--accent">
                  {actionsBadge}
                </span>
              )}
            </span>
          ),
        },
      ],
    },
    {
      type: "group",
      label: "回顾",
      children: [
        {
          key: "/weekly",
          icon: <BarChartOutlined />,
          label: <Link to="/weekly">周回顾</Link>,
        },
      ],
    },
    {
      type: "group",
      label: "工具",
      children: [
        {
          key: "export",
          icon: <DownloadOutlined />,
          label: "导出数据",
          onClick: () => void handleExport(),
        },
      ],
    },
    ...(user?.role === "admin"
      ? [
          {
            type: "group" as const,
            label: "平台",
            children: [
              {
                key: "/admin",
                icon: <SafetyCertificateOutlined />,
                label: <Link to="/admin">平台管理</Link>,
              },
            ],
          },
        ]
      : []),
  ];

  const activeKey = selectedKey;

  return (
    <Layout className="app-shell">
      <Sider
        className="app-sider"
        width={214}
        collapsedWidth={62}
        collapsed={collapsed}
        trigger={null}
        theme="light"
        style={{
          position: "sticky",
          top: 0,
          height: "100vh",
          background: token.colorBgContainer,
          borderRight: `1px solid ${token.colorBorderSecondary}`,
        }}
      >
        <div className="sider-inner">
          <Link to="/today" className="sider-brand" aria-label="PDCA 首页">
            <WheelMark active={activeKey === "/today" ? 0 : activeKey === "/items" ? 1 : activeKey === "/act" ? 3 : -1} size={30} />
            {!collapsed && (
              <span className="sider-brand__text">
                <strong>PDCA</strong>
                <small>个人工作台</small>
              </span>
            )}
          </Link>

          <ProjectSwitcher
            projects={projects.data ?? []}
            current={currentProject}
            collapsed={collapsed}
            onSwitch={switchProject}
            onNew={() => openProjectDialog(null)}
            onSettings={() => currentProject && openProjectDialog(currentProject)}
          />

          <Menu
            className="nav"
            mode="inline"
            inlineCollapsed={collapsed}
            selectedKeys={[selectedKey]}
            items={items}
            onClick={(info) => {
              if (info.key === "export") return;
              if (info.key.startsWith("/")) navigate(info.key);
            }}
          />

          <div className="sider-foot">
            <Tooltip title={collapsed ? "展开侧栏" : "收起侧栏"} placement="right">
              <Button
                type="text"
                className="sider-collapse"
                aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
                onClick={() => {
                  const next = !collapsed;
                  setCollapsed(next);
                  localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
                }}
              >
                {collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                {!collapsed && <span>收起侧栏</span>}
              </Button>
            </Tooltip>
            {!collapsed && <p className="sider-note">项目数据按成员可见</p>}
          </div>
        </div>
      </Sider>

      <Layout>
        <Header
          className="app-header"
          style={{
            position: "sticky",
            top: 0,
            zIndex: 20,
            background: token.colorBgContainer,
          }}
        >
          <div className="app-header__crumb">
            <Breadcrumb
              items={[
                { title: "工作台" },
                { title: getPageTitle(location.pathname) },
              ]}
            />
            <div className="header-project-switch">
              <ProjectSwitcher
                compact
                projects={projects.data ?? []}
                current={currentProject}
                onSwitch={switchProject}
                onNew={() => openProjectDialog(null)}
                onSettings={() => currentProject && openProjectDialog(currentProject)}
              />
            </div>
          </div>
          <div className="app-header__meta">
            <span className="app-header__week">
              第 {dayjs().isoWeek()} 周 · {WEEKDAYS[dayjs().day()]}
            </span>
            <UserMenu />
          </div>
        </Header>

        <Content className="app-content">
          <div className="app-content__inner">
            {projects.isLoading ? (
              <Spin style={{ display: "block", margin: "80px auto" }} />
            ) : !currentProject && !location.pathname.startsWith("/admin") ? (
              <Empty description="还没有项目，先创建一个">
                <Button type="primary" icon={<PlusOutlined />} onClick={() => openProjectDialog(null)}>
                  新建项目
                </Button>
              </Empty>
            ) : (
            <Routes>
              <Route path="/" element={<Navigate to="/today" replace />} />
              <Route path="/today" element={<TodayPage onQuickAdd={() => setQuickOpen(true)} />} />
              <Route path="/items" element={<ItemsPage onQuickAdd={() => setQuickOpen(true)} />} />
              <Route path="/items/:id" element={<ItemDetailPage />} />
              <Route path="/act" element={<ActionsPage onQuickAdd={() => setQuickOpen(true)} />} />
              <Route path="/weekly" element={<WeeklyPage onQuickAdd={() => setQuickOpen(true)} />} />
              <Route
                path="/admin"
                element={user?.role === "admin" ? <AdminPage /> : <Navigate to="/today" replace />}
              />
              <Route path="/admin/*" element={<Navigate to="/today" replace />} />
              <Route path="/plan" element={<Navigate to="/items?stage=plan" replace />} />
              <Route path="/do" element={<Navigate to="/items?stage=doing" replace />} />
              <Route path="/check" element={<Navigate to="/items?stage=check" replace />} />
              <Route path="/actions" element={<Navigate to="/act" replace />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            )}
          </div>
        </Content>
      </Layout>

      <MobileTabs onQuickAdd={() => setQuickOpen(true)} />
      {quickOpen && <QuickAddDialog onClose={() => setQuickOpen(false)} />}
      <ProjectDialog
        open={projectDialogOpen}
        project={dialogProject}
        onClose={() => setProjectDialogOpen(false)}
        onChanged={(project) => void handleProjectChanged(project)}
      />
    </Layout>
  );
}

export default function App() {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const prevUserId = useRef<string | null>(null);

  useEffect(() => {
    const id = user?.id ?? null;
    if (prevUserId.current !== null && prevUserId.current !== id) {
      navigate("/", { replace: true });
    }
    prevUserId.current = id;
  }, [user, navigate]);

  if (status === "loading") {
    return <div className="boot">正在载入…</div>;
  }

  if (status === "anon") {
    return <LoginPage />;
  }

  return <Shell />;
}
