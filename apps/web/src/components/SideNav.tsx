import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, downloadExport } from "../api/client";
import { useAuth } from "../lib/auth";
import { WheelMark } from "./WheelMark";
import { NavIcon } from "./nav-icons";

const COLLAPSE_KEY = "pdca.nav.collapsed";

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
      title="导出全部数据为 JSON"
    >
      <NavIcon name="export" />
      <span className="side-nav__label">
        {state === "busy" ? "导出中" : state === "error" ? "导出失败" : "导出数据"}
      </span>
    </button>
  );
}

/**
 * 左侧主导航：参考 OpenObserve 的竖向导航，页面级切换全部放这里并配图标。
 * 保留 .nav / .pdca-nav / .pdca__tool 类名，既有 e2e 选择器不受影响。
 */
export function SideNav() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const stages = useQuery({ queryKey: ["dashboard", "stages"], queryFn: api.stages });

  const active = pathname === "/today" ? 0 : pathname.startsWith("/items") ? 1 : pathname === "/act" ? 3 : -1;
  const itemsBadge = (stages.data?.plan ?? 0) + (stages.data?.doing ?? 0);
  const actionsBadge = stages.data?.actionsOpen ?? 0;

  function toggleCollapse(): void {
    setCollapsed((value) => {
      localStorage.setItem(COLLAPSE_KEY, value ? "0" : "1");
      return !value;
    });
  }

  return (
    <aside className={collapsed ? "side-nav side-nav--collapsed" : "side-nav"}>
      <div className="side-nav__top">
        <NavLink to="/today" className="side-nav__brand" aria-label="PDCA 首页">
          <WheelMark active={active} size={30} />
          <span className="side-nav__brand-text">
            <strong>PDCA</strong>
            <small>个人工作台</small>
          </span>
        </NavLink>

        <nav className="nav side-nav__nav" aria-label="主导航">
          <p className="side-nav__group">
            <span className="side-nav__label">工作台</span>
          </p>

          <NavLink
            to="/today"
            title="今日总览"
            className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}
          >
            <NavIcon name="today" size={16} />
            <span className="side-nav__label">今日总览</span>
          </NavLink>
          <NavLink
            to="/items"
            title="全部事项"
            className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}
          >
            <NavIcon name="items" size={16} />
            <span className="side-nav__label">全部事项</span>
            {itemsBadge > 0 && (
              <span className="side-nav__badge" aria-hidden="true">
                {itemsBadge}
              </span>
            )}
          </NavLink>
          <NavLink
            to="/act"
            title="改进项"
            className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}
          >
            <NavIcon name="act" size={16} />
            <span className="side-nav__label">改进项</span>
            {actionsBadge > 0 && (
              <span className="side-nav__badge side-nav__badge--accent" aria-hidden="true">
                {actionsBadge}
              </span>
            )}
          </NavLink>

          <p className="side-nav__group">
            <span className="side-nav__label">回顾</span>
          </p>
          <NavLink
            to="/weekly"
            title="周回顾"
            className={({ isActive }) =>
              isActive ? "pdca__tool pdca__tool--on" : "pdca__tool"
            }
          >
            <NavIcon name="weekly" size={16} />
            <span className="side-nav__label">周回顾</span>
          </NavLink>

          <p className="side-nav__group">
            <span className="side-nav__label">工具</span>
          </p>
          <ExportTool />
          {user?.role === "admin" ? (
            <NavLink
              to="/admin/users"
              title="账号管理"
              className={({ isActive }) =>
                isActive ? "pdca__tool pdca__tool--on" : "pdca__tool"
              }
            >
              <NavIcon name="users" size={16} />
              <span className="side-nav__label">账号管理</span>
            </NavLink>
          ) : null}
        </nav>
      </div>

      <div className="side-nav__foot">
        <button
          type="button"
          className="side-nav__collapse"
          onClick={toggleCollapse}
          aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
          title={collapsed ? "展开侧栏" : "收起侧栏"}
        >
          <span className="side-nav__collapse-icon">
            <NavIcon name="collapse" size={15} />
          </span>
          <span className="side-nav__label">收起侧栏</span>
        </button>
        <p className="side-nav__note side-nav__label">所有数据仅自己可见</p>
      </div>
    </aside>
  );
}