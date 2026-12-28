import { describe, expect, it } from "vitest";
import { assertStrongSecret, readServerConfig, resolveSetupToken } from "./config.js";

const strongSecret = "8e31c5a9d27f4b60a1c3e5d7f90123456789abcdef0123456789abcdef012345";

describe("server configuration", () => {
  it("fails closed for missing, template and low-entropy secrets", () => {
    expect(() => readServerConfig({})).toThrow(/BETTER_AUTH_SECRET/);
    expect(() =>
      readServerConfig({ BETTER_AUTH_SECRET: "replace-with-at-least-32-random-characters" }),
    ).toThrow(/模板|低熵/);
    expect(() => readServerConfig({ BETTER_AUTH_SECRET: "a".repeat(64) })).toThrow(/模板|低熵/);
    expect(() => readServerConfig({ BETTER_AUTH_SECRET: "short" })).toThrow(/32 字节/);
    expect(() => assertStrongSecret(strongSecret)).not.toThrow();
  });

  it("requires an explicit development opt-in for the fixed local secret", () => {
    const config = readServerConfig({ PDCA_INSECURE_DEV: "1" });
    expect(config.insecureDev).toBe(true);
    expect(config.authSecret).toContain("local-dev-secret");
    expect(config.trustedOrigins).toContain("http://127.0.0.1:5173");
    expect(() => readServerConfig({ NODE_ENV: "development" })).toThrow(/BETTER_AUTH_SECRET/);
  });

  it("rejects insecure non-loopback auth URLs and malformed optional settings", () => {
    expect(() =>
      readServerConfig({
        BETTER_AUTH_SECRET: strongSecret,
        BETTER_AUTH_URL: "http://pdca.example.com",
      }),
    ).toThrow(/HTTPS/);
    expect(() =>
      readServerConfig({ BETTER_AUTH_SECRET: strongSecret, EXTRA_TRUSTED_ORIGINS: "not-a-url" }),
    ).toThrow(/EXTRA_TRUSTED_ORIGINS/);
    expect(() =>
      readServerConfig({ BETTER_AUTH_SECRET: strongSecret, GITHUB_CLIENT_ID: "only-one" }),
    ).toThrow(/GITHUB_CLIENT_SECRET/);
    expect(() =>
      readServerConfig({ BETTER_AUTH_SECRET: strongSecret, PDCA_TIMEZONE: "Not/AZone" }),
    ).toThrow(/IANA/);
    expect(() => readServerConfig({ BETTER_AUTH_SECRET: strongSecret, PORT: "70000" })).toThrow(
      /PORT/,
    );
    expect(() =>
      readServerConfig({ BETTER_AUTH_SECRET: strongSecret, PDCA_TRUSTED_PROXIES: "0.0.0.0/99" }),
    ).toThrow(/CIDR/);
  });

  it("accepts explicit secure deploy settings", () => {
    const config = readServerConfig({
      BETTER_AUTH_SECRET: strongSecret,
      BETTER_AUTH_URL: "https://pdca.example.com",
      EXTRA_TRUSTED_ORIGINS: "https://admin.example.com",
      GITHUB_CLIENT_ID: "client",
      GITHUB_CLIENT_SECRET: "secret",
      PORT: "3000",
      HOST: "0.0.0.0",
      PDCA_TIMEZONE: "UTC",
    });
    expect(config.trustedOrigins).toEqual([
      "https://pdca.example.com",
      "https://admin.example.com",
    ]);
    expect(config.github).toEqual({ clientId: "client", clientSecret: "secret" });
    expect(config.port).toBe(3000);
    expect(config.timezone).toBe("UTC");
    expect(config.allowRegistration).toBe(true);
  });

  it("lets operators close self-registration and rejects malformed values", () => {
    expect(
      readServerConfig({ BETTER_AUTH_SECRET: strongSecret, PDCA_ALLOW_REGISTRATION: "false" })
        .allowRegistration,
    ).toBe(false);
    expect(() =>
      readServerConfig({ BETTER_AUTH_SECRET: strongSecret, PDCA_ALLOW_REGISTRATION: "maybe" }),
    ).toThrow(/PDCA_ALLOW_REGISTRATION/);
  });

  it("generates high-entropy setup tokens or validates a configured one", () => {
    const first = resolveSetupToken({});
    const second = resolveSetupToken({});
    expect(first.generated).toBe(true);
    expect(first.token).not.toBe(second.token);
    expect(first.token.length).toBeGreaterThan(32);
    expect(resolveSetupToken({ PDCA_SETUP_TOKEN: strongSecret })).toEqual({
      token: strongSecret,
      generated: false,
    });
    expect(() => resolveSetupToken({ PDCA_SETUP_TOKEN: "change-me" })).toThrow(/32 字节/);
  });
});
