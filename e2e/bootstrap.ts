import { expect, type APIRequestContext } from "@playwright/test";

export const e2eApiOrigin = `http://127.0.0.1:${process.env.PDCA_E2E_API_PORT ?? "3000"}`;
export const e2eSetupToken =
  process.env.PDCA_E2E_SETUP_TOKEN ??
  "9c8f1e2d7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d";
export const e2eAdmin = {
  email: "e2e-admin@pdca.local",
  password: "e2e-admin-password-123",
};

/** Bootstrap one platform administrator through the protected first-run API. */
export async function ensureTestAdmin(request: APIRequestContext): Promise<void> {
  const status = await request.get(`${e2eApiOrigin}/api/setup/status`);
  expect(status.ok()).toBeTruthy();
  const runtime = (await status.json()) as { setupRequired?: boolean };
  if (!runtime.setupRequired) return;

  const applied = await request.post(`${e2eApiOrigin}/api/setup/apply`, {
    headers: { "x-setup-token": e2eSetupToken },
    data: { admin: e2eAdmin },
  });
  if (!applied.ok()) {
    throw new Error(`E2E admin bootstrap failed: ${applied.status()} ${await applied.text()}`);
  }
}
