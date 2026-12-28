import { describe, expect, it } from "vitest";
import {
  deriveLocalPassword,
  desktopBootstrap,
  isDesktopRuntime,
  tokenMatches,
} from "./desktop-session.js";

describe("desktop session bootstrap", () => {
  const secret = "desktop-test-secret-0123456789abcdef";

  it("derives the same local password as the desktop shell", () => {
    const expected = "H16U8rLVWzYPFhtSBH_lcQhvlZUHY0md";
    expect(deriveLocalPassword(secret)).toHaveLength(32);
    expect(deriveLocalPassword(secret)).toBe(expected);
    expect(deriveLocalPassword("another-secret")).not.toBe(deriveLocalPassword(secret));
  });

  it("only enables the bootstrap when every desktop setting is present", () => {
    expect(desktopBootstrap({})).toBeNull();
    expect(desktopBootstrap({ PDCA_DESKTOP: "1", BETTER_AUTH_SECRET: secret })).toBeNull();
    expect(
      desktopBootstrap({
        PDCA_DESKTOP: "1",
        PDCA_DESKTOP_BOOTSTRAP_TOKEN: "launch-token",
        BETTER_AUTH_SECRET: secret,
        PDCA_DESKTOP_EMAIL: "local@example.test",
        BETTER_AUTH_URL: "http://127.0.0.1:4999",
      }),
    ).toEqual({
      token: "launch-token",
      email: "local@example.test",
      password: deriveLocalPassword(secret),
      baseUrl: "http://127.0.0.1:4999",
    });
  });

  it("identifies desktop runtime mode without requiring bootstrap credentials", () => {
    expect(isDesktopRuntime({})).toBe(false);
    expect(isDesktopRuntime({ PDCA_DESKTOP: "0" })).toBe(false);
    expect(isDesktopRuntime({ PDCA_DESKTOP: "1" })).toBe(true);
  });

  it("rejects malformed or different bootstrap tokens", () => {
    expect(tokenMatches("launch-token", "launch-token")).toBe(true);
    expect(tokenMatches("launch-token", "launch-token2")).toBe(false);
    expect(tokenMatches("launch-token", "launch-tokeN")).toBe(false);
    expect(tokenMatches("", "")).toBe(true);
  });
});
