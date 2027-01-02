import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginPage } from "./LoginPage";
import * as authApi from "../../api/auth";

vi.mock("../../api/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/auth")>();
  return { ...actual, getAuthMethods: vi.fn() };
});

vi.mock("../../lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/auth")>();
  return { ...actual, useAuth: () => ({ refresh: vi.fn() }) };
});

const getMethods = vi.mocked(authApi.getAuthMethods);

function renderAt(path: string): void {
  render(
    <MemoryRouter initialEntries={[path]}>
      <LoginPage />
    </MemoryRouter>,
  );
}

describe("LoginPage 邀请链接注册", () => {
  beforeEach(() => {
    getMethods.mockReset();
    getMethods.mockResolvedValue({ password: true, github: false, registration: false });
  });

  it("关闭自助注册时普通访问没有创建账号页签", async () => {
    renderAt("/login");
    expect(await screen.findByRole("tab", { name: "登录" })).toBeInTheDocument();
    await waitFor(() => expect(getMethods).toHaveBeenCalled());
    expect(screen.queryByRole("tab", { name: "创建账号" })).not.toBeInTheDocument();
  });

  it("带邀请令牌的 /join 链接仍可创建账号", async () => {
    renderAt("/join?token=invite-token-1234567890");
    expect(await screen.findByRole("tab", { name: "创建账号" })).toBeInTheDocument();
    await waitFor(() => expect(getMethods).toHaveBeenCalled());
    expect(screen.getByRole("tab", { name: "创建账号" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "创建你的账号" })).toBeInTheDocument();
  });
});
