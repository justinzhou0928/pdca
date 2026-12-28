import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminApi, objectivesApi, remindersApi, transfersApi } from "./client";

const fetchMock = vi.fn();

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("API 客户端显式项目上下文", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => jsonResponse([]));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("并发请求各自携带调用方的 X-Project-Id", async () => {
    await Promise.all([
      objectivesApi.list("project-a"),
      objectivesApi.list("project-b"),
    ]);
    const headers = fetchMock.mock.calls.map(([, init]) =>
      new Headers((init as RequestInit).headers).get("X-Project-Id"),
    );
    expect(headers).toEqual(["project-a", "project-b"]);
  });

  it("提醒写操作也显式传递项目，不依赖历史选择", async () => {
    await remindersApi.readAll("project-c");
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get("X-Project-Id")).toBe("project-c");
    expect(init.method).toBe("POST");
  });

  it("所有权转移只请求新的 transfer-request 接口并提交目标 userId", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        id: "invite-1",
        projectId: "project-a",
        projectName: "项目 A",
        targetUserId: "user-2",
        targetEmail: "target@example.com",
        expiresAt: 123,
        token: "transfer-token",
      }),
    );
    await adminApi.requestTransfer("project-a", "user-2");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/admin/projects/project-a/transfer-request");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ userId: "user-2" });
    expect(new Headers(init.headers).get("X-Project-Id")).toBeNull();

    fetchMock.mockResolvedValueOnce(jsonResponse({ projectId: "project-a" }));
    await transfersApi.accept("transfer-token");
    const [acceptUrl, acceptInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(acceptUrl).toBe("/api/transfers/accept");
    expect(JSON.parse(String(acceptInit.body))).toEqual({ token: "transfer-token" });
    expect(new Headers(acceptInit.headers).get("X-Project-Id")).toBeNull();
  });
});
