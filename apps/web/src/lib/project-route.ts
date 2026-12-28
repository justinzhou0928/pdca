/**
 * 切换项目时，当前路径若绑定了旧项目的具体资源（如 /objectives/:id），
 * 就回到同模块的安全列表路由；其余路径保持不变。
 */
export function safeProjectRouteAfterSwitch(pathname: string): string | null {
  if (/^\/objectives\/[^/]+\/?$/.test(pathname)) return "/objectives";
  return null;
}

/** 邀请与平台管理不依赖当前项目，不应被“还没有项目”守卫隐藏。 */
export function isProjectIndependentRoute(pathname: string): boolean {
  return (
    pathname === "/join" ||
    pathname.startsWith("/join/") ||
    pathname === "/transfer" ||
    pathname.startsWith("/transfer/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/")
  );
}
