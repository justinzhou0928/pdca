import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, downloadExport } from "../api/client";
import { useAuth } from "../lib/auth";
import { WheelMark } from "./WheelMark";

function NavIcon({ name }: { name: "today" | "items" | "act" | "weekly" | "export" | "users" }) {
  const common = {
    width: 15,
    height: 15,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.4,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (name) {
    case "today":
      return (
        <svg {...common}>
          <rect x="2.5" y="3.5" width="11" height="10" rx="2" />
          <path d="M2.5 6.5h11M5.5 2.5v2M10.5 2.5v2" />
          <path d="M5.5 9.5h2M5.5 11.5h4" />
        </svg>
      );
    case "items":
      return (
        <svg {...common}>
          <path d="M3 4.5h10M3 8h10M3 11.5h7" />
          <circle cx="1.4" cy="4.5" r="0.6" fill="currentColor" stroke="none" />
          <circle cx="1.4" cy="8" r="0.6" fill="currentColor" stroke="none" />
          <circle cx="1.4" cy="11.5" r="0.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case "act":
      return (
        <svg {...common}>
          <path d="M8 2.5v3.2M8 10.3v3.2M2.5 8h3.2M10.3 8h3.2" />
          <path d="M4.2 4.2 6 6M10 10l1.8 1.8M11.8 4.2 10 6M6 10l-1.8 1.8" />
        </svg>
      );
    case "weekly":
      return (
        <svg {...common}>
          <path d="M2.5 12.5V7M6 12.5V3.5M9.5 12.5V8.5M13 12.5V5.5" />
        </svg>
      );
    case "export":
      return (
        <svg {...common}>
          <path d="M8 2.5v7M5.2 6.7 8 9.5l2.8-2.8M2.8 12.5h10.4" />
        </svg>
      );
    case "users":
      return (
        <svg {...common}>
          <circle cx="6" cy="5.5" r="2.3" />
          <path d="M2 13c0-2.2 1.8-3.6 4-3.6s4 1.4 4 3.6" />
          <path d="M11 4.2a2 2 0 0 1 0 3.6M12 9.6c1.2.5 2 1.6 2 3.4" />
        </svg>
      );
  }
}

function ExportTool() {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");

  async function handleClick(): Promise<void> {
    setState("busy");
    try {
      await downloadExport();
      setState("idle");
    } catch {
      setState("error");
    }
  }

  return (
    <button
      type="button"
      className="pdca__tool pdca__tool--button topnav__tool"
      onClick={() => void handleClick()}
      disabled={state === "busy"}
      title="导出全部数据为 JSON"
    >
      <NavIcon name="export" />
      <span className="topnav__tool-text">
        {state === "busy" ? "导出中" : state === "error" ? "导出失败" : "导出"}
      </span>
    </button>
  );
}

/**
 * 顶部主导航：把原来占一整列的侧栏收进顶栏，内容区获得完整宽度。
 * 保留 .nav / .pdca-nav / .pdca__tool 类名，既有 e2e 选择器不受影响。
 */
export function TopNav() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const active = pathname === "/today" ? 0 : pathname.startsWith("/items") ? 1 : pathname === "/act" ? 3 : -1;
  const stages = useQuery({ queryKey: ["dashboard", "stages"], queryFn: api.stages });

  const itemsBadge = (stages.data?.plan ?? 0) + (stages.data?.doing ?? 0);
  const actionsBadge = stages.data?.actionsOpen ?? 0;

  return (
    <div className="topnav">
      <NavLink to="/today" className="topnav__brand" aria-label="PDCA 首页">
        <WheelMark active={active} size={30} />
        <span className="topnav__brand-text">
          <strong>PDCA</strong>
          <small>个人工作台</small>
        </span>
      </NavLink>

      <nav className="nav topnav__links" aria-label="主导航">
        <NavLink
          to="/today"
          className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}
        >
          <NavIcon name="today" />
          今日总览
        </NavLink>
        <NavLink
          to="/items"
          className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}
        >
          <NavIcon name="items" />
          全部事项
          {itemsBadge > 0 && (
            <span className="topnav__badge" aria-hidden="true">
              {itemsBadge}
            </span>
          )}
        </NavLink>
        <NavLink
          to="/act"
          className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}
        >
          <NavIcon name="act" />
          改进项
          {actionsBadge > 0 && (
            <span className="topnav__badge topnav__badge--accent" aria-hidden="true">
              {actionsBadge}
            </span>
          )}
        </NavLink>
        <span className="topnav__sep" aria-hidden="true" />
        <NavLink
          to="/weekly"
          className={({ isActive }) =>
            isActive ? "pdca__tool pdca__tool--on topnav__tool" : "pdca__tool topnav__tool"
          }
        >
          <NavIcon name="weekly" />
          周回顾
        </NavLink>
        <ExportTool />
        {user?.role === "admin" && (
          <NavLink
            to="/admin/users"
            className={({ isActive }) =>
              isActive ? "pdca__tool pdca__tool--on topnav__tool" : "pdca__tool topnav__tool"
            }
          >
            <NavIcon name="users" />
            账号管理
          </NavLink>
        )}
      </nav>
    </div>
  );
}
