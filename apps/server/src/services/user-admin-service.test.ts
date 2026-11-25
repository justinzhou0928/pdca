import { describe, expect, it } from "vitest";
import { createTestContext, managePoolLifecycle } from "../test/helpers.js";
import { createItem } from "./item-service.js";
import { deleteUser, previewUserDeletion } from "./user-admin-service.js";

managePoolLifecycle();

async function setRole(tenant: Awaited<ReturnType<typeof createTestContext>>, role: string): Promise<void> {
  await tenant.pool.query('update auth."user" set role = $2 where id = $1', [tenant.user.id, role]);
}

describe("用户管理：删除", () => {
  it("预览会统计个人空间业务数据并要求 force", async () => {
    const target = await createTestContext();
    const item = await target.inTenant((db, ctx) =>
      createItem(db, ctx.tenantId, { title: "待清理事项" }),
    );

    const preview = await previewUserDeletion(target.pool, "actor", target.user.id);
    expect(preview.canDelete).toBe(true);
    expect(preview.requiresForce).toBe(true);
    expect(preview.counts.items).toBe(1);
    expect(preview.counts.total).toBe(1);
    expect(preview.personalOrganizations).toHaveLength(1);
    expect(item.id).toBeGreaterThan(0);
  });

  it("有数据且未 force 时拒绝删除", async () => {
    const target = await createTestContext();
    await target.inTenant((db, ctx) => createItem(db, ctx.tenantId, { title: "不能静默删" }));

    await expect(deleteUser(target.pool, "actor", target.user.id, false)).rejects.toMatchObject({
      code: "USER_HAS_DATA",
    });
  });

  it("force 后清空业务数据、租户和用户", async () => {
    const target = await createTestContext();
    const item = await target.inTenant((db, ctx) =>
      createItem(db, ctx.tenantId, { title: "强制清理事项" }),
    );

    const result = await deleteUser(target.pool, "actor", target.user.id, true);
    expect(result.items).toBe(1);
    expect(result.organizations).toBe(1);

    const users = await target.pool.query('select id from auth."user" where id = $1', [target.user.id]);
    const orgs = await target.pool.query("select id from tenancy.organization where id = $1", [target.tenantId]);
    const rows = await target.pool.query("select id from app.items where id = $1", [item.id]);
    expect(users.rows).toHaveLength(0);
    expect(orgs.rows).toHaveLength(0);
    expect(rows.rows).toHaveLength(0);
  });

  it("不能删除自己", async () => {
    const target = await createTestContext();
    await expect(deleteUser(target.pool, target.user.id, target.user.id, true)).rejects.toMatchObject({
      code: "CANNOT_DELETE_SELF",
    });
  });

  it("不能删除最后一个平台管理员", async () => {
    const target = await createTestContext();
    const others = await target.pool.query(
      'select id from auth."user" where role = $1 and id <> $2',
      ["admin", target.user.id],
    );
    await target.pool.query('update auth."user" set role = $1 where role = $2 and id <> $3', [
      "user",
      "admin",
      target.user.id,
    ]);
    await setRole(target, "admin");

    try {
      await expect(deleteUser(target.pool, "another-admin", target.user.id, true)).rejects.toMatchObject({
        code: "LAST_ADMIN",
      });
    } finally {
      await setRole(target, "user");
      for (const row of others.rows as Array<{ id: string }>) {
        await target.pool.query('update auth."user" set role = $1 where id = $2', ["admin", row.id]);
      }
    }
  });
});
