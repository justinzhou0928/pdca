import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import dayjs from "dayjs";
import isoWeek from "dayjs/plugin/isoWeek.js";

dayjs.extend(isoWeek);

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

const SECTIONS: Array<[string, string, string]> = [
  ["/admin", "管理", "账号管理"],
  ["/weekly", "回顾", "周回顾"],
  ["/act", "工作台", "改进项"],
  ["/today", "工作台", "今日总览"],
  ["/items/", "工作台", "事项详情"],
  ["/items", "工作台", "全部事项"],
];

/** 顶栏只放当前位置、周次和账号；页面切换在左侧栏。 */
export function TopBar({ children }: { children?: ReactNode }) {
  const { pathname } = useLocation();
  const match = SECTIONS.find(([path]) =>
    path.length > 1 && path.endsWith("/") ? pathname.startsWith(path) : pathname === path,
  );
  const section = match?.[1] ?? "工作台";
  const title = match?.[2] ?? "今日总览";

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <div className="topbar__crumb">
          <Link to="/today" className="topbar__brand-mini" aria-label="PDCA 首页">
            PDCA
          </Link>
          <span className="topbar__crumb-sep" aria-hidden="true">
            /
          </span>
          <span>{section}</span>
          <span className="topbar__crumb-sep" aria-hidden="true">
            /
          </span>
          <strong>{title}</strong>
        </div>
        <div className="topbar__meta">
          <span className="topbar__week">
            第 {dayjs().isoWeek()} 周 · {WEEKDAYS[dayjs().day()]}
          </span>
          {children}
        </div>
      </div>
    </header>
  );
}