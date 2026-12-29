import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./auth";
import * as authApi from "../api/auth";
import { advanceAuthEpoch, currentAuthEpoch } from "../api/client";
import type { AuthUser } from "../api/auth";

vi.mock("../api/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/auth")>();
  return {
    ...actual,
    getSession: vi.fn(),
    signOut: vi.fn(),
  };
});

const getSessionMock = vi.mocked(authApi.getSession);
const signOutMock = vi.mocked(authApi.signOut);
const user: AuthUser = { id: "u1", email: "user@example.com", name: "测试用户", role: null };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function Probe() {
  const { status, user: current, error, refresh, signOutOf } = useAuth();
  const [signOutMessage, setSignOutMessage] = useState("");
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="user">{current?.email ?? "无"}</span>
      <span data-testid="error">{error ?? ""}</span>
      <span data-testid="signout-message">{signOutMessage}</span>
      <button type="button" onClick={() => void refresh()}>
        刷新
      </button>
      <button type="button" onClick={() => void refresh({ force: true })}>
        强制刷新
      </button>
      <button
        type="button"
        onClick={() => void signOutOf().then((message) => setSignOutMessage(message ?? "已退出"))}
      >
        退出
      </button>
    </div>
  );
}

function renderAuth() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

describe("AuthProvider 会话状态机", () => {
  beforeEach(() => {
    getSessionMock.mockReset();
    signOutMock.mockReset();
  });

  it("初始化从 loading 进入 authenticated", async () => {
    const pending = deferred<AuthUser | null>();
    getSessionMock.mockReturnValueOnce(pending.promise);
    renderAuth();
    expect(screen.getByTestId("status")).toHaveTextContent("loading");
    await act(async () => pending.resolve(user));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    expect(screen.getByTestId("user")).toHaveTextContent(user.email);
  });

  it("5xx 进入 error 而不是匿名，并可在重试后恢复", async () => {
    getSessionMock.mockRejectedValueOnce(new authApi.AuthRequestError("认证服务暂时不可用"));
    getSessionMock.mockResolvedValueOnce(user);
    renderAuth();
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("error"));
    expect(screen.getByTestId("error")).toHaveTextContent("认证服务暂时不可用");
    await userEvent.click(screen.getByRole("button", { name: "刷新" }));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    expect(getSessionMock).toHaveBeenCalledTimes(2);
  });

  it("并发 refresh 只发送一次会话请求", async () => {
    getSessionMock.mockResolvedValueOnce(null);
    renderAuth();
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("anonymous"));
    const pending = deferred<AuthUser | null>();
    getSessionMock.mockReturnValueOnce(pending.promise);
    await userEvent.click(screen.getByRole("button", { name: "刷新" }));
    await userEvent.click(screen.getByRole("button", { name: "刷新" }));
    expect(getSessionMock).toHaveBeenCalledTimes(2);
    await act(async () => pending.resolve(null));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("anonymous"));
  });

  it("并发 401 只清一次缓存并只刷新一次", async () => {
    getSessionMock.mockResolvedValueOnce(user);
    const queryClient = renderAuth();
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    const clearSpy = vi.spyOn(queryClient, "clear");
    const pending = deferred<AuthUser | null>();
    getSessionMock.mockReturnValueOnce(pending.promise);
    const epoch = currentAuthEpoch();
    act(() => {
      window.dispatchEvent(new CustomEvent("pdca:unauthorized", { detail: { epoch } }));
      window.dispatchEvent(new CustomEvent("pdca:unauthorized", { detail: { epoch } }));
      window.dispatchEvent(new CustomEvent("pdca:unauthorized", { detail: { epoch } }));
    });
    expect(getSessionMock).toHaveBeenCalledTimes(2);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve(null));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("anonymous"));
  });

  it("旧请求响应不得覆盖较新的登录态", async () => {
    const oldRequest = deferred<AuthUser | null>();
    const newRequest = deferred<AuthUser | null>();
    getSessionMock.mockReturnValueOnce(oldRequest.promise);
    getSessionMock.mockReturnValueOnce(newRequest.promise);
    renderAuth();
    await userEvent.click(screen.getByRole("button", { name: "强制刷新" }));
    await act(async () => newRequest.resolve(user));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    await act(async () => oldRequest.resolve(null));
    expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
    expect(screen.getByTestId("user")).toHaveTextContent(user.email);
  });

  it("匿名状态或旧会话代际的 401 不触发清理与刷新", async () => {
    getSessionMock.mockResolvedValueOnce(null);
    const queryClient = renderAuth();
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("anonymous"));
    const clearSpy = vi.spyOn(queryClient, "clear");
    act(() => {
      window.dispatchEvent(
        new CustomEvent("pdca:unauthorized", { detail: { epoch: currentAuthEpoch() } }),
      );
    });
    expect(getSessionMock).toHaveBeenCalledTimes(1);
    expect(clearSpy).not.toHaveBeenCalled();
    await act(async () => {
      getSessionMock.mockResolvedValueOnce(user);
    });
    await userEvent.click(screen.getByRole("button", { name: "强制刷新" }));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    const staleEpoch = currentAuthEpoch();
    advanceAuthEpoch();
    clearSpy.mockClear();
    act(() => {
      window.dispatchEvent(new CustomEvent("pdca:unauthorized", { detail: { epoch: staleEpoch } }));
    });
    expect(getSessionMock).toHaveBeenCalledTimes(2);
    expect(clearSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
  });

  it("退出服务端失败时保留登录态并返回错误", async () => {
    getSessionMock.mockResolvedValueOnce(user);
    signOutMock.mockRejectedValueOnce(new authApi.AuthRequestError("退出登录失败"));
    const queryClient = renderAuth();
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    queryClient.setQueryData(["keep"], "cached");
    await userEvent.click(screen.getByRole("button", { name: "退出" }));
    await waitFor(() =>
      expect(screen.getByTestId("signout-message")).toHaveTextContent("退出登录失败"),
    );
    expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
    expect(screen.getByTestId("user")).toHaveTextContent(user.email);
    expect(queryClient.getQueryData(["keep"])).toBe("cached");
  });

  it("退出服务端成功后清空缓存并进入匿名", async () => {
    getSessionMock.mockResolvedValueOnce(user);
    signOutMock.mockResolvedValueOnce();
    const queryClient = renderAuth();
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    queryClient.setQueryData(["keep"], "cached");
    await userEvent.click(screen.getByRole("button", { name: "退出" }));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("anonymous"));
    expect(queryClient.getQueryData(["keep"])).toBeUndefined();
  });

  it("退出失败时从被中止的刷新中恢复登录态", async () => {
    getSessionMock.mockResolvedValueOnce(user);
    signOutMock.mockRejectedValueOnce(new authApi.AuthRequestError("退出登录失败"));
    renderAuth();
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    const pending = deferred<AuthUser | null>();
    getSessionMock.mockReturnValueOnce(pending.promise);
    act(() => {
      window.dispatchEvent(
        new CustomEvent("pdca:unauthorized", { detail: { epoch: currentAuthEpoch() } }),
      );
    });
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("loading"));
    getSessionMock.mockResolvedValueOnce(user);
    await userEvent.click(screen.getByRole("button", { name: "退出" }));
    await waitFor(() =>
      expect(screen.getByTestId("signout-message")).toHaveTextContent("退出登录失败"),
    );
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    expect(screen.getByTestId("user")).toHaveTextContent(user.email);
  });
});
