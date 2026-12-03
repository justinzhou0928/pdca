import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestContext, managePoolLifecycle, requestJson, listAllItems } from "../test/helpers.js";
import { items } from "../db/pg/schema.js";
import { createItem, getItemDetail } from "../services/item-service.js";
import type { ApiErrorPayload, PageResult, Item } from "@pdca/shared";
import { AppError } from "../lib/errors.js";

managePoolLifecycle();

describe("RLS：项目隔离", () => {
  it("A 项目读不到 B 项目的事项", async () => {
    const a = await createTestContext();
    const b = await createTestContext();

    const bItem = await b.inProject((db, ctx) => createItem(db, ctx.projectId, { title: "B 的私密事项" }));

    await a.inProject(async (db) => {
      const rows = await listAllItems(db, {});
      expect(rows.map((row) => row.id)).not.toContain(bItem.id);
    });

    await a.inProject(async (db) => {
      await expect(getItemDetail(db, bItem.id)).rejects.toBeInstanceOf(AppError);
    });

    const res = await requestJson<ApiErrorPayload>(a.app, `/api/items/${bItem.id}`);
    expect(res.status).toBe(404);
  });

  it("跨项目写入被 RLS 拒绝（SQLSTATE 42501）", async () => {
    const a = await createTestContext();
    const b = await createTestContext();

    await expect(
      a.inProject((db) =>
        db.insert(items).values({
          projectId: b.projectId,
          title: "越权写入",
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      ),
    ).rejects.toMatchObject({ cause: { code: "42501" } });

    const bRow = await b.inProject((db, ctx) => createItem(db, ctx.projectId, { title: "B 待改事项" }));
    await a.inProject(async (db) => {
      const updated = await db
        .update(items)
        .set({ title: "篡改" })
        .where(eq(items.id, bRow.id))
        .returning();
      expect(updated).toHaveLength(0);
    });
  });

  it("未设置 app.project_id 时读不到任何行", async () => {
    const t = await createTestContext();
    await t.inProject((db, ctx) => createItem(db, ctx.projectId, { title: "有数据" }));

    const client = await t.pool.connect();
    try {
      const res = await client.query("select id from app.items");
      expect(res.rows).toHaveLength(0);
    } finally {
      client.release();
    }
  });

  it("会话带 admin 角色也不会跨项目读取业务数据", async () => {
    const a = await createTestContext({ role: "admin" });
    const b = await createTestContext();

    const created = await requestJson<Item>(b.app, "/api/items", {
      method: "POST",
      body: { title: "B 项目私有事项" },
    });
    expect(created.status).toBe(201);

    const res = await requestJson<PageResult<Item>>(a.app, "/api/items?q=B%20%E9%A1%B9%E7%9B%AE");
    expect(res.status).toBe(200);
    expect(res.body.items.map((item) => item.id)).not.toContain(created.body.id);
  });
});