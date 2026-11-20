import { useState } from "react";
import { Link, Navigate, NavLink, Route, Routes } from "react-router-dom";
import dayjs from "dayjs";
import { downloadExport } from "./api/client";
import { ClosureRail } from "./components/ClosureRail";
import { ActionsPage } from "./pages/ActionsPage";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { ItemDetailPage } from "./pages/ItemDetailPage";
import { ItemsPage } from "./pages/ItemsPage";
import { LoginPage } from "./pages/LoginPage";
import { TodayPage } from "./pages/TodayPage";
import { WeeklyPage } from "./pages/WeeklyPage";
import { useAuth } from "./lib/auth";

function ExportButton() {
  const [status, setStatus] = useState<"idle" | "busy" | "error">("idle");

  async function handleClick(): Promise<void> {
    setStatus("busy");
    try {
      await downloadExport();
      setStatus("idle");
    } catch {
      setStatus("error");
    }
  }

  const label =
    status === "busy" ? "导出中" : status === "error" ? "导出失败" : "导出 JSON";

  return (
    <button
      type="button"
      className="btn btn--text"
      onClick={() => void handleClick()}
      disabled={status === "busy"}
    >
      {label}
    </button>
  );
}

function UserMenu() {
  const { user, signOutOf } = useAuth();
  if (!user) return null;

  return (
    <span className="user-menu">
      <span className="masthead__date" title={user.email}>
        {user.name}
      </span>
      <button type="button" className="btn btn--text" onClick={() => void signOutOf()}>
        退出
      </button>
    </span>
  );
}

function navClass({ isActive }: { isActive: boolean }): string {
  return isActive ? "nav__link nav__link--on" : "nav__link";
}

function Shell() {
  const { user } = useAuth();

  return (
    <div className="app">
      <div className="frame">
        <div className="main-col">
          <header className="masthead">
            <div className="masthead__inner">
              <Link to="/" className="wordmark">
                <span className="wordmark__name">PDCA</span>
                <span className="wordmark__sub">个人任务台</span>
              </Link>

              <nav className="nav" aria-label="主导航">
                <NavLink to="/" end className={navClass}>
                  今日
                </NavLink>
                <NavLink to="/items" end className={navClass}>
                  全部
                </NavLink>
                <NavLink to="/actions" className={navClass}>
                  改进项
                </NavLink>
                <NavLink to="/weekly" className={navClass}>
                  周复盘
                </NavLink>
                {user?.role === "admin" && (
                  <NavLink to="/admin/users" className={navClass}>
                    账号
                  </NavLink>
                )}
              </nav>

              <div className="masthead__meta">
                <span className="masthead__date">{dayjs().format("YYYY.MM.DD")}</span>
                <ExportButton />
                <UserMenu />
              </div>
            </div>
          </header>

          <main className="main-body">
            <Routes>
              <Route path="/" element={<TodayPage />} />
              <Route path="/items" element={<ItemsPage />} />
              <Route path="/items/:id" element={<ItemDetailPage />} />
              <Route path="/actions" element={<ActionsPage />} />
              <Route path="/weekly" element={<WeeklyPage />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>

          <footer className="foot">多租户云端版，数据按租户隔离在 PostgreSQL 中。</footer>
        </div>

        <ClosureRail />
      </div>
    </div>
  );
}

export default function App() {
  const { status, user } = useAuth();

  if (status === "loading") {
    return (
      <div className="login">
        <p className="page__note">正在检查登录状态…</p>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return <Shell />;
}
