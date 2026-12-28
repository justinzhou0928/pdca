import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AuthRequestError,
  getSession,
  sameOriginCallbackUrl,
  signOut,
} from "./auth";

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("认证 API", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("getSession 将 401 视为匿名，将 5xx 视为错误", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { message: "未登录" }));
    await expect(getSession()).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce(jsonResponse(503, { message: "服务不可用" }));
    await expect(getSession()).rejects.toBeInstanceOf(AuthRequestError);
  });

  it("getSession 网络失败时抛出错误而不是匿名", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("network down"));
    await expect(getSession()).rejects.toThrow("无法连接认证服务");
  });

  it("signOut 仅在服务端成功时 resolve", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { message: "退出失败" }));
    await expect(signOut()).rejects.toBeInstanceOf(AuthRequestError);

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(signOut()).resolves.toBeUndefined();
  });

  it("GitHub 回跳保留同源 pathname 与 search", () => {
    expect(
      sameOriginCallbackUrl({
        origin: "https://app.example",
        pathname: "/join",
        search: "?token=invite-token",
      }),
    ).toBe("https://app.example/join?token=invite-token");
    expect(
      sameOriginCallbackUrl({
        origin: "https://app.example",
        pathname: "/transfer",
        search: "?token=transfer-token&project=Demo",
      }),
    ).toBe("https://app.example/transfer?token=transfer-token&project=Demo");
    expect(
      sameOriginCallbackUrl({
        origin: "https://app.example",
        pathname: "//evil.example/steal",
        search: "?token=x",
      }),
    ).toBe("https://app.example/");
  });
});
