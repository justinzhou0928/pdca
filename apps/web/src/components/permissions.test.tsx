import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectRole, WorkItem } from "@pdca/shared";
import { ProjectProvider } from "../lib/project";
import { ToastProvider } from "../lib/toast";
import { WorkItemsPage } from "../features/work/WorkItemsPage";

const fetchMock = vi.fn();

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

const task: WorkItem = {
  id: 1,
  objectiveId: null,
  parentId: null,
  title: "只读任务",
  description: null,
  status: "todo",
  ownerId: null,
  owner: null,
  dueAt: null,
  allDay: true,
  reminderOffsetsMinutes: [],
  recurrenceSeriesId: null,
  occurrenceAt: null,
  position: 0,
  originCheckInId: null,
  completedAt: null,
  createdBy: null,
  updatedBy: null,
  createdAt: 1,
  updatedAt: 1,
};

function renderPage(role: ProjectRole) {
  fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/api/projects")) {
      return jsonResponse([
        {
          id: "p1",
          name: "权限测试项目",
          visibility: "private",
          role,
          ownerId: "u1",
          memberCount: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      ]);
    }
    if (url.includes("/api/work-items")) return jsonResponse([task]);
    if (url.includes("/api/objectives")) return jsonResponse([]);
    throw new Error(`unexpected request ${url}`);
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={["/tasks"]}>
          <ProjectProvider>
            <WorkItemsPage />
          </ProjectProvider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("viewer 只读权限门控", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("viewer 看不到新建、编辑和任务状态写入口", async () => {
    renderPage("viewer");
    expect(await screen.findByText("只读任务")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /新建任务/ })).not.toBeInTheDocument();
    expect(screen.queryByTitle("编辑任务")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "任务状态" })).not.toBeInTheDocument();
    expect(document.querySelector(".task-status-text")).toHaveTextContent("待开始");
  });

  it("editor 仍可使用共享 can() 允许的写入口", async () => {
    renderPage("editor");
    expect(await screen.findByText("只读任务")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /新建任务/ })).toBeInTheDocument();
    expect(screen.getByTitle("编辑任务")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "任务状态" })).toBeInTheDocument();
  });
});
