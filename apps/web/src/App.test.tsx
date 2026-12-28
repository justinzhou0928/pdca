import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { AuthProvider } from "./lib/auth";
import * as authApi from "./api/auth";

vi.mock("./api/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api/auth")>();
  return { ...actual, getSession: vi.fn() };
});
vi.mock("./Shell", () => ({ Shell: () => <div>工作台已就绪</div> }));
vi.mock("./lib/project", () => ({
  ProjectProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("./features/access/LoginPage", () => ({
  LoginPage: () => <div>登录页</div>,
}));

const getSessionMock = vi.mocked(authApi.getSession);

describe("App 会话错误态", () => {
  beforeEach(() => {
    getSessionMock.mockReset();
  });

  it("初始化失败显示错误与重试按钮，重试成功后进入工作台", async () => {
    getSessionMock.mockRejectedValueOnce(new authApi.AuthRequestError("认证服务暂时不可用"));
    getSessionMock.mockResolvedValueOnce({
      id: "u1",
      email: "user@example.com",
      name: "测试用户",
      role: null,
    });
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/登录状态检查失败/)).toBeInTheDocument();
    expect(screen.getByText(/认证服务暂时不可用/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "重试" }));
    await waitFor(() => expect(screen.getByText("工作台已就绪")).toBeInTheDocument());
    expect(getSessionMock).toHaveBeenCalledTimes(2);
  });
});
