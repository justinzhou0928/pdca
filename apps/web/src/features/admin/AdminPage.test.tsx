import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../lib/toast";
import { AdminPage } from "./AdminPage";
import * as client from "../../api/client";

vi.mock("../../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/client")>();
  return {
    ...actual,
    adminApi: {
      ...actual.adminApi,
      overview: vi.fn(),
      users: vi.fn(),
      projects: vi.fn(),
      audit: vi.fn(),
    },
  };
});

const overviewMock = vi.mocked(client.adminApi.overview);
const usersMock = vi.mocked(client.adminApi.users);
const projectsMock = vi.mocked(client.adminApi.projects);
const auditMock = vi.mocked(client.adminApi.audit);

describe("AdminPage 按活动 tab 加载", () => {
  beforeEach(() => {
    overviewMock.mockReset().mockResolvedValue({
      users: 1,
      projects: 1,
      sharedProjects: 0,
      archivedProjects: 0,
    });
    usersMock.mockReset().mockResolvedValue([]);
    projectsMock.mockReset().mockResolvedValue([]);
    auditMock.mockReset().mockResolvedValue([]);
  });

  it("进入页面只请求概览与当前项目 tab，切换后才加载其他 tab", async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AdminPage />
        </ToastProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(projectsMock).toHaveBeenCalledTimes(1));
    expect(overviewMock).toHaveBeenCalledTimes(1);
    expect(usersMock).not.toHaveBeenCalled();
    expect(auditMock).not.toHaveBeenCalled();

    const usersTab = await screen.findByRole("button", { name: "用户" });
    await user.click(usersTab);
    await waitFor(() => expect(usersMock).toHaveBeenCalledTimes(1));
    expect(auditMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "操作记录" }));
    await waitFor(() => expect(auditMock).toHaveBeenCalledTimes(1));
  });
});
