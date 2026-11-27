import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { downloadExport } from "../api/client";
import { useAuth } from "../lib/auth";
import { WheelMark } from "./WheelMark";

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

      <div className="pdca__nav">
        <NavLink
          to="/today"
          className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}
        >
          今日总览
        </NavLink>
        <NavLink
          to="/items"
          className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}
        >
          全部事项
        </NavLink>
        <NavLink
          to="/act"
          className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}
        >
          改进项
        </NavLink>
      </div>

      <div className="pdca__tools">
        <NavLink
          to="/weekly"
          className={({ isActive }) => (isActive ? "pdca__tool pdca__tool--on" : "pdca__tool")}
        >
          周回顾
        </NavLink>
        <ExportTool />
        {user?.role === "admin" && (
          <NavLink
            to="/admin/users"
            className={({ isActive }) => (isActive ? "pdca__tool pdca__tool--on" : "pdca__tool")}
          >
            账号管理
          </NavLink>
        )}
      </div>

      <p className="pdca__note">个人空间 · 数据按账号隔离</p>
    </nav>
  );
}
