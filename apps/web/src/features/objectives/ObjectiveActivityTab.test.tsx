import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Comment, ObjectiveActivityPage, ObjectiveSummary } from "@pdca/shared";
import { ToastProvider } from "../../lib/toast";
import { ObjectiveActivityTab } from "./ObjectiveActivityTab";
import * as client from "../../api/client";

vi.mock("../../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/client")>();
  return {
    ...actual,
    objectivesApi: {
      ...actual.objectivesApi,
      addComment: vi.fn(),
    },
  };
});

vi.mock("../../lib/project", () => ({
  useProject: () => ({
    currentProject: { id: "p1", name: "评论测试项目", role: "editor" },
    can: () => true,
  }),
}));

const addCommentMock = vi.mocked(client.objectivesApi.addComment);
const objective = {
  id: 1,
  title: "测试目标",
  createdAt: 1,
  dueAt: null,
  owner: null,
  reviewer: null,
  metric: null,
  progress: { percent: 0 },
  workCounts: { done: 0, total: 0 },
} as unknown as ObjectiveSummary;
const data: ObjectiveActivityPage = { comments: [], activities: [] };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function renderTab(canComment: boolean) {
  const queryClient = new QueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ObjectiveActivityTab
          objective={objective}
          data={data}
          isLoading={false}
          canComment={canComment}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("目标评论提交", () => {
  beforeEach(() => {
    addCommentMock.mockReset();
  });

  it("提交期间继续输入的新内容在成功后保留", async () => {
    const user = userEvent.setup();
    const pending = deferred<Comment>();
    addCommentMock.mockReturnValueOnce(pending.promise);
    renderTab(true);
    const input = screen.getByLabelText("发表评论");
    await user.type(input, "第一条评论");
    await user.click(screen.getByRole("button", { name: /发表评论/ }));
    expect(addCommentMock).toHaveBeenCalledWith("p1", 1, "第一条评论");
    await user.type(input, "；继续输入");
    await act(async () =>
      pending.resolve({
        id: 9,
        objectiveId: 1,
        body: "第一条评论",
        author: null,
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("发表评论")).toHaveValue("第一条评论；继续输入"),
    );
  });

  it("没有新输入时成功后清空输入框", async () => {
    const user = userEvent.setup();
    addCommentMock.mockResolvedValueOnce({
      id: 10,
      objectiveId: 1,
      body: "仅此一条",
      author: null,
      createdAt: 1,
      updatedAt: 1,
    });
    renderTab(true);
    const input = screen.getByLabelText("发表评论");
    await user.type(input, "仅此一条");
    await user.click(screen.getByRole("button", { name: /发表评论/ }));
    await waitFor(() => expect(screen.getByLabelText("发表评论")).toHaveValue(""));
  });

  it("无评论权限时不显示评论写入口", () => {
    renderTab(false);
    expect(screen.queryByLabelText("发表评论")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /发表评论/ })).not.toBeInTheDocument();
  });
});
