import { afterEach, describe, expect, it, vi } from "vitest";
import { startKumaHeartbeat } from "./heartbeat.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Kuma 推送心跳", () => {
  it("数据库探活通过后 GET 推送地址", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    const stop = startKumaHeartbeat({
      url: "https://kuma.example.com/api/push/token",
      intervalMs: 60_000,
      check: () => Promise.resolve(),
    });

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://kuma.example.com/api/push/token");
    stop();
  });

  it("数据库探活失败时不推送，避免虚假 UP", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const stop = startKumaHeartbeat({
      url: "https://kuma.example.com/api/push/token",
      intervalMs: 60_000,
      check: () => Promise.reject(new Error("db down")),
    });

    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    expect(fetchMock).not.toHaveBeenCalled();
    stop();
  });

  it("推送返回非 2xx 时只记一次告警", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 502 });
    vi.stubGlobal("fetch", fetchMock);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const stop = startKumaHeartbeat({
      url: "https://kuma.example.com/api/push/token",
      intervalMs: 60_000,
      check: () => Promise.resolve(),
    });

    await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
    stop();
  });
});