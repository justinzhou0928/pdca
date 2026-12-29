import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Shell } from "./Shell";
import { ToastProvider } from "./lib/toast";

vi.mock("./lib/auth", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { id: "u1", email: "user@example.com", name: "测试用户", role: null },
    error: null,
    refresh: vi.fn(),
    signOutOf: vi.fn().mockResolvedValue(null),
  }),
  useOptionalAuth: () => null,
}));
vi.mock("./lib/runtime", () => ({ useRuntime: () => ({ desktop: false }) }));
vi.mock("./lib/project", () => ({
  useProject: () => ({
    projects: [],
    currentProject: null,
    isLoading: false,
    error: null,
    selectProject: vi.fn(),
    refreshProjects: vi.fn(),
    can: () => false,
  }),
}));
vi.mock("./features/today/TodayPage", () => ({ TodayPage: () => <div>今日页</div> }));
vi.mock("./features/objectives/ObjectivesPage", () => ({
  ObjectivesPage: () => <div>目标页</div>,
}));
vi.mock("./features/objectives/ObjectiveDetailPage", () => ({
  ObjectiveDetailPage: () => <div>目标详情</div>,
}));
vi.mock("./features/work/WorkItemsPage", () => ({ WorkItemsPage: () => <div>任务页</div> }));
vi.mock("./features/weekly/WeeklyPage", () => ({ WeeklyPage: () => <div>周检查页</div> }));
vi.mock("./features/admin/AdminPage", () => ({ AdminPage: () => <div>平台管理页</div> }));
vi.mock("./features/access/JoinPage", () => ({ JoinPage: () => <div>邀请页</div> }));

describe("Shell 全局快捷键", () => {
  it("弹层打开时 / 快捷键不把焦点抢到背景搜索框", async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/today"]}>
          <ToastProvider>
            <Shell />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await user.click(screen.getByRole("button", { name: /新建项目/ }));
    const dialog = await screen.findByRole("dialog", { name: "新建项目" });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    const search = screen.getByLabelText("搜索目标");
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }));
    });
    expect(search).not.toHaveFocus();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });
});
