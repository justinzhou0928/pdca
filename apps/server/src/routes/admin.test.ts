import { describe, expect, it } from "vitest";
import type { ApiErrorPayload } from "@pdca/shared";
import { createTestContext, managePoolLifecycle, requestJson } from "../test/helpers.js";
import { createItem } from "../services/item-service.js";

managePoolLifecycle();

describe("API：管理员删除账号", () => {
  it("非管理员不能读取删除预览", async () => {
    const actor = await createTestContext();
    const target = await createTestContext();

    const res = await requestJson<ApiErrorPayload>(
      actor.app,
      `/api/admin/users/${target.user.id}/deletion-preview`,
    );
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("管理员预览后 force 删除有数据的账号", async () => {
    const actor = await createTestContext({ role: "admin" });
    const target = await createTestContext();
    const item = await target.inTenant((db, ctx) =>
      createItem(db, ctx.tenantId, { title: "管理员删除目标" }),
    );

    const preview = await requestJson<{ requiresForce: boolean; counts: { items: number } }>(
      actor.app,
      `/api/admin/users/${target.user.id}/deletion-preview`,
    );
    expect(preview.status).toBe(200);
    expect(preview.body.requiresForce).toBe(true);
    expect(preview.body.counts.items).toBe(1);

    const deleted = await requestJson<{ email: string; items: number }>(
      actor.app,
      `/api/admin/users/${target.user.id}?force=true`,
      { method: "DELETE" },
    );
    expect(deleted.status).toBe(200);
    expect(deleted.body.items).toBe(1);

    const users = await target.pool.query('select id from auth."user" where id = $1', [target.user.id]);
    const rows = await target.pool.query("select id from app.items where id = $1", [item.id]);
    expect(users.rows).toHaveLength(0);
    expect(rows.rows).toHaveLength(0);
  });

  it("管理员不能删除自己", async () => {
    const actor = await createTestContext({ role: "admin" });

    const res = await requestJson<ApiErrorPayload>(
      actor.app,
      `/api/admin/users/${actor.user.id}?force=true`,
      { method: "DELETE" },
    );
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CANNOT_DELETE_SELF");
  });
});
