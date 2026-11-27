import { describe, expect, it } from "vitest";
import {
  asPlatformAdmin,
  createTestContext,
  managePoolLifecycle,
} from "../test/helpers.js";
import { listAdminAudit, recordAdminAudit } from "./admin-audit-service.js";

managePoolLifecycle();

describe("管理员审计", () => {
  it("平台管理员可写入并读取，普通租户不可见", async () => {
    const t = await createTestContext();
    const target = await createTestContext();

    await asPlatformAdmin(t, (db) =>
      recordAdminAudit(db, {
        actorId: t.user.id,
        actorEmail: t.user.email,
        action: "user.reset_password",
        targetUserId: target.user.id,
        targetEmail: target.user.email,
        detail: { reason: "测试" },
        ip: "127.0.0.1",
      }),
    );

    const events = await asPlatformAdmin(t, (db) => listAdminAudit(db, 10));
    const event = events.find((row) => row.targetUserId === target.user.id);
    expect(event).toMatchObject({
      actorId: t.user.id,
      actorEmail: t.user.email,
      action: "user.reset_password",
      targetEmail: target.user.email,
      detail: { reason: "测试" },
    });

    const hidden = await t.inTenant((db) => listAdminAudit(db, 10));
    expect(hidden).toHaveLength(0);
  });

  it("删除账号会在同一事务内写审计", async () => {
    const t = await createTestContext();
    const target = await createTestContext();
    const { deleteUser } = await import("./user-admin-service.js");

    await deleteUser(t.pool, t.user.id, target.user.id, true, t.user.email);

    const events = await asPlatformAdmin(t, (db) => listAdminAudit(db, 10));
    expect(events.some((row) => row.action === "user.delete" && row.targetUserId === target.user.id)).toBe(true);
  });
});