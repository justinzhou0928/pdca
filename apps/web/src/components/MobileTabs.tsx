import { NavLink } from "react-router-dom";

const TABS = [
  { to: "/today", label: "今日", end: true },
  { to: "/items", label: "事项", end: false },
  { to: "/act", label: "改进", end: false },
  { to: "/weekly", label: "回顾", end: false },
];

/** 移动端主导航：固定底部四格，替代桌面侧栏；桌面不渲染视觉。 */
export function MobileTabs() {
  return (
    <nav className="mobile-tabs" aria-label="主导航">
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={({ isActive }) =>
            isActive ? "mobile-tab mobile-tab--on" : "mobile-tab"
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}