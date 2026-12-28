import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { normalizeClientIpHeaders } from "./client-ip.js";

function socket(remoteAddress: string) {
  return { incoming: { socket: { remoteAddress, remotePort: 12345, remoteFamily: "IPv4" } } };
}

function headerApp(trusted: string[]) {
  const app = new Hono();
  app.get("/", (c) => {
    const normalized = normalizeClientIpHeaders(c, trusted);
    return c.json({
      forwardedFor: normalized.get("x-forwarded-for"),
      realIp: normalized.get("x-real-ip"),
    });
  });
  return app;
}

describe("client IP normalization", () => {
  it("ignores spoofed forwarding headers from an untrusted socket", async () => {
    const response = await headerApp(["127.0.0.1/32"]).fetch(
      new Request("http://localhost/", {
        headers: { "x-forwarded-for": "1.2.3.4", "x-real-ip": "5.6.7.8" },
      }),
      socket("203.0.113.10"),
    );
    expect(await response.json()).toEqual({
      forwardedFor: "203.0.113.10",
      realIp: null,
    });
  });

  it("uses the rightmost untrusted hop behind a trusted proxy", async () => {
    const response = await headerApp(["127.0.0.1/32"]).fetch(
      new Request("http://localhost/", {
        headers: { "x-forwarded-for": "1.2.3.4, 198.51.100.7" },
      }),
      socket("127.0.0.1"),
    );
    expect(await response.json()).toMatchObject({ forwardedFor: "198.51.100.7" });
  });

  it("supports IPv4-mapped IPv6 sockets and strips forwarding headers without a socket", async () => {
    const mapped = await headerApp(["127.0.0.1/32"]).fetch(
      new Request("http://localhost/", { headers: { "x-forwarded-for": "1.2.3.4" } }),
      socket("::ffff:127.0.0.1"),
    );
    expect(await mapped.json()).toMatchObject({ forwardedFor: "1.2.3.4" });

    const app = new Hono();
    app.get("/", (c) => {
      const normalized = normalizeClientIpHeaders(c, ["127.0.0.1/32"]);
      return c.json({ forwardedFor: normalized.get("x-forwarded-for") });
    });
    const noSocket = await app.request("/", { headers: { "x-forwarded-for": "1.2.3.4" } });
    expect(await noSocket.json()).toEqual({ forwardedFor: null });
  });
});
