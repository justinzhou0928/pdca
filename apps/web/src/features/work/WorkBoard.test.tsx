import type { ComponentType, ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkItemNode, WorkItemStatus } from "@pdca/shared";
import * as client from "../../api/client";
import { ToastProvider } from "../../lib/toast";
import { WorkBoard } from "./WorkBoard";

vi.mock("@xyflow/react", async () => {
  const react = await import("react");
  type MockNode = { id: string; type?: string; data: unknown };
  const ReactFlow = ({
    nodes,
    nodeTypes,
  }: {
    nodes: MockNode[];
    nodeTypes: Record<string, ComponentType<{ id: string; data: unknown }>>;
  }) =>
    react.createElement(
      "div",
      { "data-testid": "react-flow" },
      nodes.map((node) => {
        const Component = node.type ? nodeTypes[node.type] : undefined;
        return Component
          ? react.createElement(Component, { key: node.id, id: node.id, data: node.data })
          : null;
      }),
    );
  const PassThrough = ({ children }: { children?: ReactNode }) =>
    react.createElement(react.Fragment, null, children);
  return {
    ReactFlow,
    ReactFlowProvider: PassThrough,
    Background: () => null,
    BackgroundVariant: { Dots: "dots" },
    Controls: () => null,
    MiniMap: () => null,
    Handle: () => null,
    Position: { Top: "top", Bottom: "bottom", Left: "left" },
    useReactFlow: () => ({ fitView: () => Promise.resolve(true) }),
  };
});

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

function node(id: number, status: WorkItemStatus, children: WorkItemNode[] = []): WorkItemNode {
  return {
    id,
    objectiveId: 1,
    parentId: null,
    title: `任务 ${id}`,
    description: null,
    status,
    ownerId: null,
    owner: null,
    dueAt: null,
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
    children,
  };
}

function renderBoard(nodes: WorkItemNode[]) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <WorkBoard
          objectiveId={1}
          objectiveTitle="测试目标"
          objectiveStatus="on_track"
          nodes={nodes}
          canCreate
          canUpdate
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("工作拆解白板（React Flow）", () => {
  beforeEach(() => {
    updateMock.mockReset();
    updateMock.mockResolvedValue(undefined as never);
  });

  it("渲染根节点、阶段与子任务，进度取实际完成数", () => {
    renderBoard([node(1, "todo", [node(2, "todo"), node(3, "done")]), node(4, "todo")]);
    expect(screen.getByText("测试目标")).toBeInTheDocument();
    expect(screen.getByText("1 / 4 已完成")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "任务 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "任务 4" })).toBeInTheDocument();
  });

  it("勾选完成会调用更新接口", async () => {
    const user = userEvent.setup();
    renderBoard([node(1, "todo", [node(2, "todo")])]);
    await user.click(screen.getByRole("button", { name: "完成任务 任务 2" }));
    await waitFor(() => expect(updateMock).toHaveBeenCalledWith("p1", 2, { status: "done" }));
  });

  it("点阶段编号折叠整列", async () => {
    const user = userEvent.setup();
    renderBoard([node(1, "todo", [node(2, "todo"), node(3, "done")]), node(4, "todo")]);
    await user.click(screen.getByRole("button", { name: "折叠阶段 任务 1" }));
    expect(screen.getByRole("button", { name: "展开阶段 任务 1" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "任务 2" })).not.toBeInTheDocument();
  });

  it("点阶段名称聚焦：只显示该阶段，能返回总览", async () => {
    const user = userEvent.setup();
    renderBoard([node(1, "todo", [node(2, "todo")]), node(4, "todo")]);
    await user.click(screen.getByRole("button", { name: "任务 1" }));
    expect(screen.getByRole("button", { name: /返回总览/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "任务 4" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /返回总览/ }));
    expect(screen.getByRole("button", { name: "任务 4" })).toBeInTheDocument();
  });

  it("一列超过 6 条折叠尾部，点开显示全部", async () => {
    const user = userEvent.setup();
    const stage = node(
      1,
      "todo",
      Array.from({ length: 7 }, (_, index) => node(10 + index, "todo")),
    );
    renderBoard([stage]);
    expect(screen.getByRole("button", { name: /还有 3 条/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "任务 16" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /还有 3 条/ }));
    expect(screen.getByRole("button", { name: "任务 16" })).toBeInTheDocument();
  });

  it("任务超过 24 条：自动紧凑并默认隐藏已完成，可按列展开", async () => {
    const user = userEvent.setup();
    const stages = Array.from({ length: 5 }, (_, s) =>
      node(
        10 + s,
        "todo",
        Array.from({ length: 5 }, (_, c) => node(100 + s * 10 + c, c < 2 ? "done" : "todo")),
      ),
    );
    const { container } = renderBoard(stages);
    expect(container.querySelector(".work-board--compact")).not.toBeNull();
    expect(screen.getByRole("button", { name: /隐藏已完成/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const doneGroups = screen.getAllByRole("button", { name: "已完成 2" });
    expect(doneGroups).toHaveLength(5);
    await user.click(doneGroups[0]!);
    expect(screen.getByRole("button", { name: "收起已完成 2" })).toBeInTheDocument();
  });
});
