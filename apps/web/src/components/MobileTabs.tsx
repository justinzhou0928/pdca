import { NavLink } from "react-router-dom";

const TABS = [
  { to: "/today", label: "今日", end: true },
  { to: "/items", label: "事项", end: false },
  { to: "/act", label: "改进", end: false },
  { to: "/weekly", label: "回顾", end: false },
];

/** 移动端主导航：固定底部四格 + 中央新建，替代桌面侧栏。 */
export function MobileTabs({ onQuickAdd }: { onQuickAdd: () => void }) {
  function renderTab(tab: (typeof TABS)[number]) {
    return (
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
    );
  }

  return (
    <nav className="mobile-tabs" aria-label="主导航">
      {TABS.slice(0, 2).map(renderTab)}
      <button
        type="button"
        className="mobile-tabs__add"
        onClick={onQuickAdd}
        aria-label="新建事项"
        aria-keyshortcuts="N"
        title="新建事项（N）"
      >
        <span aria-hidden="true">＋</span>
      </button>
      {TABS.slice(2).map(renderTab)}
    </nav>
  );
}