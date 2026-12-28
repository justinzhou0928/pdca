import * as Dialog from "@radix-ui/react-dialog";
import { NavLink } from "react-router-dom";
import { Drawer, Icon } from "../lib/ui";
import { SidebarContent } from "./SidebarContent";

const MOBILE_LINKS = [
  { to: "/today", label: "今日", icon: "home" },
  { to: "/objectives", label: "目标", icon: "target" },
  { to: "/tasks", label: "任务", icon: "tasks" },
  { to: "/weekly", label: "周检查", icon: "calendar" },
] as const;

export function MobileMenuButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      className="icon-button mobile-menu-button"
      type="button"
      aria-label="打开导航菜单"
      title="打开导航菜单"
      onClick={onOpen}
    >
      <span className="mobile-menu-bars" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </button>
  );
}

export function MobileNavDrawer({
  open,
  onClose,
  onNewProject,
  onSettings,
  onSignOut,
}: {
  open: boolean;
  onClose: () => void;
  onNewProject: () => void;
  onSettings: () => void;
  onSignOut: () => void;
}) {
  if (!open) return null;
  return (
    <Drawer
      onClose={onClose}
      titleId="mobile-nav-title"
      className="sidebar mobile-sidebar"
      overlayClassName="drawer-overlay mobile-nav-overlay"
    >
      <Dialog.Title id="mobile-nav-title" className="sr-only">
        导航菜单
      </Dialog.Title>
      <button
        className="icon-button mobile-nav-close"
        type="button"
        aria-label="关闭导航菜单"
        title="关闭导航菜单"
        onClick={onClose}
      >
        <Icon name="x" />
      </button>
      <SidebarContent
        onNewProject={() => {
          onClose();
          onNewProject();
        }}
        onSettings={() => {
          onClose();
          onSettings();
        }}
        onNavigate={onClose}
        onSignOut={() => {
          onClose();
          onSignOut();
        }}
      />
    </Drawer>
  );
}

export function MobileTabs({ onMore }: { onMore: () => void }) {
  const tabClass = ({ isActive }: { isActive: boolean }) =>
    `mobile-tab${isActive ? " is-active" : ""}`;
  return (
    <nav className="mobile-tabs" aria-label="移动端主导航">
      {MOBILE_LINKS.map((link) => (
        <NavLink key={link.to} to={link.to} className={tabClass}>
          <Icon name={link.icon} />
          <span>{link.label}</span>
        </NavLink>
      ))}
      <button className="mobile-tab" type="button" aria-label="打开更多导航" onClick={onMore}>
        <Icon name="more" />
        <span>更多</span>
      </button>
    </nav>
  );
}
