import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectiveDialog } from "./ObjectiveDialog";
import { parseMetricValues } from "./metric-input";
import * as client from "../../api/client";

vi.mock("../../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/client")>();
  return {
    ...actual,
    objectivesApi: {
      ...actual.objectivesApi,
      create: vi.fn(),
      update: vi.fn(),
    },
    projectsApi: {
      ...actual.projectsApi,
      detail: vi.fn().mockResolvedValue({
        project: { id: "p1", name: "指标测试项目", role: "editor" },
        members: [{ id: "m1", userId: "u1", email: "user@example.com", role: "owner" }],
      }),
    },
  };
});

vi.mock("../../lib/project", () => ({
  useProject: () => ({
    currentProject: { id: "p1", name: "指标测试项目", role: "editor" },
    can: () => true,
  }),
}));

vi.mock("../../lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/auth")>();
  return {
    ...actual,
    useAuth: () => ({
      user: { id: "u1", email: "user@example.com", name: "测试用户", role: null },
      changeLocale: vi.fn(),
    }),
  };
});

const createMock = vi.mocked(client.objectivesApi.create);

describe("目标指标输入", () => {
  beforeEach(() => {
    createMock.mockReset();
  });

  it('空白当前值不会被 Number("") 当成 0', () => {
    expect(parseMetricValues({ baseline: "10", target: "5", current: "  " })).toEqual({
      values: null,
      error: "当前值不能为空",
    });
    expect(parseMetricValues({ baseline: "10", target: "5", current: "7" })).toEqual({
      values: { baseline: 10, target: 5, current: 7 },
      error: null,
    });
  });

  it("表单留空当前值时报错且不提交", async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <ObjectiveDialog onClose={vi.fn()} onSaved={vi.fn()} />
      </QueryClientProvider>,
    );
    await user.type(screen.getByLabelText("目标标题"), "降低交付周期");
    await user.type(screen.getByLabelText("成功标准"), "交付周期缩短到 5 天");
    await user.click(screen.getByRole("checkbox"));
    await user.type(screen.getByLabelText("指标名称"), "交付周期");
    await user.type(screen.getByLabelText("基线"), "10");
    await user.type(screen.getByLabelText("目标"), "5");
    await user.click(screen.getByRole("button", { name: "创建目标" }));
    await waitFor(() => expect(screen.getByText("当前值不能为空")).toBeInTheDocument());
    expect(createMock).not.toHaveBeenCalled();
  });
});
