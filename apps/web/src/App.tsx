import { useEffect, useRef, useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import { downloadExport } from "./api/client";
import { ClosureRail } from "./components/ClosureRail";
import { PdcaRail } from "./components/PdcaRail";
import { ActionsPage } from "./pages/ActionsPage";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { CheckPage } from "./pages/CheckPage";
import { DoPage } from "./pages/DoPage";
import { ItemDetailPage } from "./pages/ItemDetailPage";
import { ItemsPage } from "./pages/ItemsPage";
import { LoginPage } from "./pages/LoginPage";
import { PlanPage } from "./pages/PlanPage";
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

function Shell() {
  return (
    <div className="app">
      <div className="frame">
        <PdcaRail />

        <div className="main-col">
          <header className="masthead">
            <div className="masthead__inner">
              <Link to="/" className="wordmark">
                <span className="wordmark__name">PDCA</span>
                <span className="wordmark__sub">戴明环工作台</span>
              </Link>

              <div className="masthead__meta">
                <span className="masthead__date">{dayjs().format("YYYY.MM.DD")}</span>
                <ExportButton />
                <UserMenu />
              </div>
            </div>
          </header>

          <main className="main-body">
            <Routes>
              <Route path="/" element={<PlanPage />} />
              <Route path="/plan" element={<PlanPage />} />
              <Route path="/do" element={<DoPage />} />
              <Route path="/check" element={<CheckPage />} />
              <Route path="/act" element={<ActionsPage />} />
              <Route path="/today" element={<TodayPage />} />
              <Route path="/items" element={<ItemsPage />} />
              <Route path="/items/:id" element={<ItemDetailPage />} />
              <Route path="/actions" element={<Navigate to="/act" replace />} />
              <Route path="/weekly" element={<WeeklyPage />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>

          <footer className="foot">
            一轮 PDCA：计划 → 执行 → 检查 → 改进，再回到计划。数据按租户隔离在 PostgreSQL 中。
          </footer>
        </div>

        <ClosureRail />
      </div>
    </div>
  );
}

export default function App() {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const prevUserId = useRef<string | null>(null);

  // 账号切换/登出时重置路由：SPA 内换账号会保留旧 URL，
  // 普通账号若落在 /admin/users 会直接看到 403；首次加载不动，保留深链。
  useEffect(() => {
    const id = user?.id ?? null;
    if (prevUserId.current !== null && prevUserId.current !== id) {
      navigate("/", { replace: true });
    }
    prevUserId.current = id;
  }, [user?.id, navigate]);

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
