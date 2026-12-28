import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../lib/toast";
import { TransferPage } from "./TransferPage";
import * as client from "../../api/client";

const projectMock = vi.hoisted(() => ({
  refreshProjects: vi.fn(),
  selectProject: vi.fn(),
}));

vi.mock("../../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/client")>();
  return {
    ...actual,
    transfersApi: { accept: vi.fn() },
  };
});
vi.mock("../../lib/project", () => ({ useProject: () => projectMock }));
vi.mock("../../lib/auth", () => ({
  useAuth: () => ({
    user: { id: "u2", email: "target@example.com", name: "目标用户", role: null },
  }),
}));

const acceptMock = vi.mocked(client.transfersApi.accept);

function transferUrl(expires = Date.now() + 60_000): string {
  const params = new URLSearchParams({
    token: "transfer-token-123",
    project: "转移测试项目",
    account: "target@example.com",
    expires: String(expires),
  });
  return `/transfer?${params.toString()}`;
}

function renderPage(url = transferUrl()) {
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/transfer" element={<TransferPage />} />
          <Route path="/today" element={<div>今日工作台</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe("TransferPage 所有权转移确认", () => {
  beforeEach(() => {
    acceptMock.mockReset();
    projectMock.refreshProjects.mockReset().mockResolvedValue(undefined);
    projectMock.selectProject.mockReset();
  });

  it("显示项目与目标账号，确认成功后刷新项目并跳转", async () => {
    const user = userEvent.setup();
    acceptMock.mockResolvedValueOnce({ projectId: "p1" });
    renderPage();
    expect(screen.getByText("转移测试项目")).toBeInTheDocument();
    expect(screen.getByText("target@example.com")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /确认接受所有权转移/ }));
    await waitFor(() => expect(acceptMock).toHaveBeenCalledWith("transfer-token-123"));
    expect(projectMock.refreshProjects).toHaveBeenCalledTimes(1);
    expect(projectMock.selectProject).toHaveBeenCalledWith("p1");
    expect(await screen.findByText("今日工作台")).toBeInTheDocument();
  });

  it("服务端拒绝时显示错误且不跳转", async () => {
    const user = userEvent.setup();
    acceptMock.mockRejectedValueOnce(
      new client.ApiError("该所有权转移邀请不属于当前账号", "FORBIDDEN", 403),
    );
    renderPage();
    await user.click(screen.getByRole("button", { name: /确认接受所有权转移/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("该所有权转移邀请不属于当前账号");
    expect(projectMock.selectProject).not.toHaveBeenCalled();
    expect(screen.queryByText("今日工作台")).not.toBeInTheDocument();
  });

  it("过期链接直接提示并禁用确认按钮", () => {
    renderPage(transferUrl(Date.now() - 1_000));
    expect(screen.getByRole("alert")).toHaveTextContent("确认链接已过期");
    expect(screen.getByRole("button", { name: /确认接受所有权转移/ })).toBeDisabled();
    expect(acceptMock).not.toHaveBeenCalled();
  });
});
