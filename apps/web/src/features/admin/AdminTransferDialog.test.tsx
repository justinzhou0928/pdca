import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminProject, OwnershipTransferInvitation } from "@pdca/shared";
import { ToastProvider } from "../../lib/toast";
import { AdminTransferDialog, buildTransferLink } from "./AdminTransferDialog";
import * as client from "../../api/client";

vi.mock("../../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/client")>();
  return {
    ...actual,
    adminApi: {
      ...actual.adminApi,
      users: vi.fn(),
      requestTransfer: vi.fn(),
    },
  };
});

const usersMock = vi.mocked(client.adminApi.users);
const requestTransferMock = vi.mocked(client.adminApi.requestTransfer);
const project: AdminProject = {
  id: "project-1",
  name: "转移测试项目",
  ownerEmail: "owner@example.com",
  visibility: "private",
  memberCount: 1,
  archived: false,
  createdAt: 1,
  updatedAt: 1,
};
const invitation: OwnershipTransferInvitation = {
  id: "invitation-1",
  projectId: project.id,
  projectName: project.name,
  targetUserId: "u2",
  targetEmail: "target@example.com",
  expiresAt: Date.now() + 24 * 60 * 60 * 1000,
  token: "transfer-token-123",
};

function renderDialog() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AdminTransferDialog project={project} onClose={vi.fn()} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("所有权转移链接生成", () => {
  beforeEach(() => {
    usersMock.mockReset().mockResolvedValue([
      {
        id: "u2",
        email: "target@example.com",
        name: "目标用户",
        role: null,
        projectCount: 0,
        createdAt: 1,
      },
    ]);
    requestTransferMock.mockReset().mockResolvedValue(invitation);
  });

  it("选择目标用户后生成 /transfer?token 链接且不直接转让", async () => {
    const user = userEvent.setup();
    renderDialog();
    await screen.findByRole("option", { name: "目标用户 · target@example.com" });
    await user.selectOptions(screen.getByLabelText("目标用户"), "u2");
    await user.click(screen.getByRole("button", { name: "生成确认链接" }));
    const input = await screen.findByLabelText("一次性确认链接");
    expect(requestTransferMock).toHaveBeenCalledWith("project-1", "u2");
    const link = (input as HTMLInputElement).value;
    const url = new URL(link);
    expect(url.pathname).toBe("/transfer");
    expect(url.searchParams.get("token")).toBe(invitation.token);
    expect(url.searchParams.get("project")).toBe(project.name);
    expect(url.searchParams.get("account")).toBe(invitation.targetEmail);
    expect(url.searchParams.get("expires")).toBe(String(invitation.expiresAt));
    expect(
      screen.getByText(
        "所有权不会立即变更。目标账号确认后，对方成为项目所有者，原所有者保留为可编辑成员。",
      ),
    ).toBeInTheDocument();
  });

  it("链接构造函数保留同源 /transfer 路径和 token", () => {
    const link = buildTransferLink(invitation, "https://app.example");
    expect(link.startsWith("https://app.example/transfer?token=transfer-token-123")).toBe(true);
  });

  it("复制按钮写入生成的一次性确认链接", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderDialog();
    await screen.findByRole("option", { name: "目标用户 · target@example.com" });
    await user.selectOptions(screen.getByLabelText("目标用户"), "u2");
    await user.click(screen.getByRole("button", { name: "生成确认链接" }));
    const input = (await screen.findByLabelText("一次性确认链接")) as HTMLInputElement;
    await user.click(screen.getByRole("button", { name: "复制" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(input.value));
  });
});
