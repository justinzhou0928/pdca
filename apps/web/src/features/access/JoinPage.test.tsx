import { StrictMode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectDetail } from "@pdca/shared";
import { ToastProvider } from "../../lib/toast";
import { JoinPage } from "./JoinPage";
import * as client from "../../api/client";

const projectMock = vi.hoisted(() => ({
  refreshProjects: vi.fn(),
  selectProject: vi.fn(),
}));

vi.mock("../../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/client")>();
  return {
    ...actual,
    projectsApi: {
      ...actual.projectsApi,
      acceptInvite: vi.fn(),
    },
  };
});

// Return fresh callback identities on every render, matching the real ProjectProvider while
// its projects query settles.
vi.mock("../../lib/project", () => ({
  useProject: () => ({
    refreshProjects: (...args: unknown[]) => projectMock.refreshProjects(...args),
    selectProject: (...args: unknown[]) => projectMock.selectProject(...args),
  }),
}));

const acceptMock = vi.mocked(client.projectsApi.acceptInvite);

const detail: ProjectDetail = {
  project: {
    id: "p1",
    name: "邀请测试项目",
    visibility: "shared",
    role: "viewer",
    ownerId: "u1",
    memberCount: 2,
    createdAt: 1,
    updatedAt: 1,
  },
  members: [],
};

function renderPage(strict = false): void {
  const tree = (
    <ToastProvider>
      <MemoryRouter initialEntries={["/join?token=invite-token-1234567890"]}>
        <Routes>
          <Route path="/join" element={<JoinPage />} />
          <Route path="/today" element={<div>今日工作台</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
  render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

describe("JoinPage 邀请接受", () => {
  beforeEach(() => {
    acceptMock.mockReset();
    projectMock.refreshProjects.mockReset().mockResolvedValue(undefined);
    projectMock.selectProject.mockReset();
  });

  it("接受失败时显示错误并可重试", async () => {
    const user = userEvent.setup();
    acceptMock.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(detail);
    renderPage();
    expect(await screen.findByText("接受邀请失败，请重试")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "重试" }));
    await waitFor(() => expect(acceptMock).toHaveBeenCalledTimes(2));
    expect(projectMock.selectProject).toHaveBeenCalledWith("p1");
    expect(await screen.findByText("今日工作台")).toBeInTheDocument();
  });

  it("接受成功但刷新项目列表失败后重试不重复消费一次性令牌", async () => {
    const user = userEvent.setup();
    acceptMock.mockResolvedValueOnce(detail);
    projectMock.refreshProjects
      .mockRejectedValueOnce(new Error("refresh failed"))
      .mockResolvedValueOnce(undefined);
    renderPage();
    expect(await screen.findByText("接受邀请失败，请重试")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "重试" }));
    await waitFor(() => expect(projectMock.refreshProjects).toHaveBeenCalledTimes(2));
    expect(acceptMock).toHaveBeenCalledTimes(1);
    expect(projectMock.selectProject).toHaveBeenCalledWith("p1");
    expect(await screen.findByText("今日工作台")).toBeInTheDocument();
  });

  it("StrictMode 双执行时只调用一次接受接口", async () => {
    acceptMock.mockResolvedValueOnce(detail);
    renderPage(true);
    expect(await screen.findByText("今日工作台")).toBeInTheDocument();
    expect(acceptMock).toHaveBeenCalledTimes(1);
    expect(projectMock.selectProject).toHaveBeenCalledWith("p1");
  });
});
