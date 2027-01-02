import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor, WorkItemNode, WorkItemStatus } from "@pdca/shared";
import * as client from "../../api/client";
import { ToastProvider } from "../../lib/toast";
import { TaskTree } from "./TaskTree";

vi.mock("../../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/client")>();
  return {
    ...actual,
    workItemsApi: {
      ...actual.workItemsApi,
      update: vi.fn(),
    },
  };
});

vi.mock("../../lib/project", () => ({
  useProject: () => ({
    currentProject: { id: "p1", name: "测试项目", role: "editor" },
    can: () => true,
  }),
}));

const updateMock = vi.mocked(client.workItemsApi.update);
const OWNER: Actor = { id: "u1", name: "周正直", email: "zhengzhi@example.com" };
const OTHER: Actor = { id: "u2", name: "王小明", email: "wang@example.com" };

function node(
  id: number,
  status: WorkItemStatus,
  options: { children?: WorkItemNode[]; owner?: Actor | null; dueAt?: number | null } = {},
): WorkItemNode {
  return {
    id,
    objectiveId: 1,
    parentId: null,
    title: `任务 ${id}`,
    description: null,
    status,
    ownerId: options.owner === undefined ? OWNER.id : (options.owner?.id ?? null),
    owner: options.owner === undefined ? OWNER : options.owner,
    dueAt: options.dueAt ?? null,
    allDay: true,
    reminderOffsetsMinutes: [],
    recurrenceSeriesId: null,
    occurrenceAt: null,
    position: id,
    originCheckInId: null,
    completedAt: null,
    createdBy: null,
    updatedBy: null,
    createdAt: 1,
    updatedAt: 1,
    children: options.children ?? [],
  };
}

function renderTree(
  nodes: WorkItemNode[],
  options: { canCreate?: boolean; canUpdate?: boolean } = {},
) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <TaskTree
          objectiveId={1}
          nodes={nodes}
          canCreate={options.canCreate ?? false}
          canUpdate={options.canUpdate ?? false}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("任务清单（稿纸）", () => {
  beforeEach(() => {
    updateMock.mockReset();
    updateMock.mockResolvedValue(undefined as never);
  });

  it("渲染根任务与子任务，折叠后隐藏子任务", async () => {
    const user = userEvent.setup();
    renderTree([node(1, "todo", { children: [node(2, "todo")] })], { canUpdate: true });
    expect(screen.getByRole("button", { name: "任务 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "任务 2" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "收起子任务" }));
    expect(screen.queryByRole("button", { name: "任务 2" })).not.toBeInTheDocument();
  });

  it("同一负责人时行内不重复显示负责人，混排时逐行显示", () => {
    const { container, unmount } = renderTree([node(1, "done"), node(2, "done")]);
    expect(screen.queryByText("周正直")).not.toBeInTheDocument();
    expect(container.querySelectorAll(".task-owner").length).toBe(0);
    unmount();

    renderTree([node(1, "done"), node(2, "done", { owner: OTHER })]);
    expect(screen.getAllByText("周正直").length).toBe(1);
    expect(screen.getByText("王小明")).toBeInTheDocument();
  });

  it("没有截止日期时不渲染占位破折号", () => {
    const { container } = renderTree([
      node(1, "done"),
      node(2, "todo", { dueAt: 1_770_000_000_000 }),
    ]);
    const dues = container.querySelectorAll(".task-due");
    expect(dues.length).toBe(1);
    expect(dues[0]?.textContent).not.toBe("—");
  });

  it("只读时已完成任务不再重复显示状态文字，未完成任务显示", () => {
    renderTree([node(1, "done"), node(2, "todo")]);
    expect(screen.queryByText("已完成")).not.toBeInTheDocument();
    expect(screen.getByText("待开始")).toBeInTheDocument();
  });

  it("子任务不再占整行「添加子任务」，改为每行一个可聚焦的加号按钮", () => {
    const { container } = renderTree(
      [node(1, "todo", { children: [node(2, "todo"), node(3, "todo")] })],
      { canCreate: true, canUpdate: true },
    );
    expect(container.querySelectorAll(".task-add-row--child").length).toBe(0);
    expect(screen.getAllByRole("button", { name: "添加子任务" }).length).toBe(3);
    expect(screen.getByRole("button", { name: "添加任务" })).toBeInTheDocument();
  });

  it("没有创建权限时没有添加入口", () => {
    renderTree([node(1, "done")]);
    expect(screen.queryByRole("button", { name: "添加子任务" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "添加任务" })).not.toBeInTheDocument();
  });

  it("勾选任务仍然调用更新接口", async () => {
    const user = userEvent.setup();
    renderTree([node(1, "todo")], { canUpdate: true });
    await user.click(screen.getByRole("button", { name: "完成任务 任务 1" }));
    await waitFor(() => expect(updateMock).toHaveBeenCalledWith("p1", 1, { status: "done" }));
  });

  it("根任务显示子任务完成进度", () => {
    renderTree([node(1, "done", { children: [node(2, "done"), node(3, "todo")] })]);
    expect(screen.getByText("1/2")).toBeInTheDocument();
  });
});
