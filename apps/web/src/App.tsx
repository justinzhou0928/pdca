import { useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import { MobileTabs } from "./components/MobileTabs";
import { PdcaRail } from "./components/PdcaRail";
import { QuickAddDialog } from "./components/QuickAddDialog";
import { ActionsPage } from "./pages/ActionsPage";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { ItemDetailPage } from "./pages/ItemDetailPage";
import { ItemsPage } from "./pages/ItemsPage";
import { LoginPage } from "./pages/LoginPage";
import { TodayPage } from "./pages/TodayPage";
import { WeeklyPage } from "./pages/WeeklyPage";
import { useAuth } from "./lib/auth";

function UserMenu() {
  const { user, signOutOf } = useAuth();
  if (!user) return null;

  return (
    <span className="user-menu">
      <span className="user-menu__name" title={user.email}>
        {user.name}
      </span>
      <button type="button" className="btn btn--text" onClick={() => void signOutOf()}>
        退出
      </button>
    </span>
  );
}

function Shell() {
  const [quickOpen, setQuickOpen] = useState(false);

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

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        跳到主要内容
      </a>

      <div className="frame">
        <PdcaRail />
        <div className="main-col">
          <header className="masthead">
            <div className="masthead__inner">
              <div className="masthead__meta">
                <span className="masthead__date">{dayjs().format("YYYY.MM.DD")}</span>
                <button
                  type="button"
                  className="btn btn--line btn--sm quick-add"
                  onClick={() => setQuickOpen(true)}
                  aria-keyshortcuts="N"
                  title="新建事项（快捷键 N）"
                >
                  <span>＋ 新建事项</span>
                  <kbd aria-hidden="true">N</kbd>
                </button>
                <UserMenu />
              </div>
            </div>
          </header>

          <main className="main-body" id="main">
            <Routes>
              <Route path="/" element={<Navigate to="/today" replace />} />
              <Route path="/today" element={<TodayPage />} />
              <Route path="/items" element={<ItemsPage />} />
              <Route path="/items/:id" element={<ItemDetailPage />} />
              <Route path="/act" element={<ActionsPage />} />
              <Route path="/weekly" element={<WeeklyPage />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="/plan" element={<Navigate to="/items?stage=plan" replace />} />
              <Route path="/do" element={<Navigate to="/items?stage=doing" replace />} />
              <Route path="/check" element={<Navigate to="/items?stage=check" replace />} />
              <Route path="/actions" element={<Navigate to="/act" replace />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </div>

        <MobileTabs onQuickAdd={() => setQuickOpen(true)} />
      {quickOpen && <QuickAddDialog onClose={() => setQuickOpen(false)} />}
    </div>
  );
}

export default function App() {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const prevUserId = useRef<string | null>(null);

  // 账号切换/登出时重置路由：SPA 内换账号会保留旧 URL。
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
