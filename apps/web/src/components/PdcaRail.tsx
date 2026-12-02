import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { downloadExport } from "../api/client";
import { useAuth } from "../lib/auth";
import { WheelMark } from "./WheelMark";

function NavIcon({ name }: { name: "today" | "items" | "act" | "weekly" | "export" | "users" }) {
  const common = {
    width: 16,
    height: 16,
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
      className="pdca__tool pdca__tool--button"
      onClick={() => void handleClick()}
      disabled={state === "busy"}
    >
      <NavIcon name="export" />
      {state === "busy" ? "导出中" : state === "error" ? "导出失败，重试" : "导出数据"}
    </button>
  );
}

/**
 * 桌面侧栏只保留一层主导航：今日 / 全部事项 / 改进项。
 * 阶段筛选留在事项页内，避免同一个概念在侧栏和页内出现两套入口。
 */
export function PdcaRail() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const active = pathname === "/today" ? 0 : pathname.startsWith("/items") ? 1 : pathname === "/act" ? 3 : -1;

  return (
    <nav className="nav pdca" aria-label="主导航">
      <header className="pdca__head">
        <WheelMark active={active} size={44} />
        <div className="pdca__ident">
          <span className="pdca__mark">PDCA</span>
          <span className="pdca__sub">个人工作台</span>
        </div>
      </header>

      <div className="pdca__nav" data-label="工作台">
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
        </NavLink>
        <NavLink
          to="/act"
          className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}
        >
          <NavIcon name="act" />
          改进项
        </NavLink>
      </div>

      <div className="pdca__tools" data-label="工具">
        <NavLink
          to="/weekly"
          className={({ isActive }) => (isActive ? "pdca__tool pdca__tool--on" : "pdca__tool")}
        >
          <NavIcon name="weekly" />
          周回顾
        </NavLink>
        <ExportTool />
        {user?.role === "admin" && (
          <NavLink
            to="/admin/users"
            className={({ isActive }) => (isActive ? "pdca__tool pdca__tool--on" : "pdca__tool")}
          >
            <NavIcon name="users" />
            账号管理
          </NavLink>
        )}
      </div>

      <p className="pdca__note">个人空间 · 数据按账号隔离</p>
    </nav>
  );
}
