import { useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, Link, useLocation, useNavigate } from "react-router-dom";
import { Layout, Menu, Breadcrumb, Button, Tooltip, theme } from "antd";
import type { MenuProps } from "antd";
import {
  BarChartOutlined,
  CalendarOutlined,
  DownloadOutlined,
  ExperimentOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  TeamOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import isoWeek from "dayjs/plugin/isoWeek.js";
import { api, downloadExport } from "./api/client";
import { MobileTabs } from "./components/MobileTabs";
import { QuickAddDialog } from "./components/QuickAddDialog";
import { WheelMark } from "./components/WheelMark";
import { TodayPage } from "./pages/TodayPage";
import { ItemsPage } from "./pages/ItemsPage";
import { ItemDetailPage } from "./pages/ItemDetailPage";
import { WeeklyPage } from "./pages/WeeklyPage";
import { ActionsPage } from "./pages/ActionsPage";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { LoginPage } from "./pages/LoginPage";
import { useAuth } from "./lib/auth";

dayjs.extend(isoWeek);

const { Sider, Header, Content } = Layout;
const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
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

function ExportItem() {
  return (
    <span className="nav-export">
      <DownloadOutlined />
      <span className="nav-export__text">导出数据</span>
    </span>
  );
}

function Shell() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [quickOpen, setQuickOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const stages = useQuery({ queryKey: ["dashboard", "stages"], queryFn: api.stages, enabled: !!user });
  const { token } = theme.useToken();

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
          ? "/admin/users"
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
          label: <ExportItem />,
          onClick: () => void handleExport(),
        },
        ...(user?.role === "admin"
          ? [
              {
                key: "/admin/users",
                icon: <TeamOutlined />,
                label: <Link to="/admin/users">账号管理</Link>,
              },
            ]
          : []),
      ],
    },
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
            {!collapsed && <p className="sider-note">所有数据仅自己可见</p>}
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
            <Link to="/today" className="app-header__brand" aria-label="PDCA 首页">
              PDCA
            </Link>
            <Breadcrumb
              items={[
                { title: "工作台" },
                { title: getPageTitle(location.pathname) },
              ]}
            />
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
            <Routes>
              <Route path="/" element={<Navigate to="/today" replace />} />
              <Route path="/today" element={<TodayPage onQuickAdd={() => setQuickOpen(true)} />} />
              <Route path="/items" element={<ItemsPage onQuickAdd={() => setQuickOpen(true)} />} />
              <Route path="/items/:id" element={<ItemDetailPage />} />
              <Route path="/act" element={<ActionsPage onQuickAdd={() => setQuickOpen(true)} />} />
              <Route path="/weekly" element={<WeeklyPage onQuickAdd={() => setQuickOpen(true)} />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="/plan" element={<Navigate to="/items?stage=plan" replace />} />
              <Route path="/do" element={<Navigate to="/items?stage=doing" replace />} />
              <Route path="/check" element={<Navigate to="/items?stage=check" replace />} />
              <Route path="/actions" element={<Navigate to="/act" replace />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </Content>
      </Layout>

      <MobileTabs onQuickAdd={() => setQuickOpen(true)} />
      {quickOpen && <QuickAddDialog onClose={() => setQuickOpen(false)} />}
    </Layout>
  );
}

function getPageTitle(pathname: string): string {
  if (pathname.startsWith("/admin")) return "账号管理";
  if (pathname.startsWith("/weekly")) return "周回顾";
  if (pathname.startsWith("/act")) return "改进项";
  if (pathname.startsWith("/items/")) return "事项详情";
  if (pathname.startsWith("/items")) return "全部事项";
  return "今日总览";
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
