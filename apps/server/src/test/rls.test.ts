import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  asPlatformAdmin,
  createTestContext,
  managePoolLifecycle,
  requestJson,
  listAllItems,
} from "../test/helpers.js";
import { items } from "../db/pg/schema.js";
import { createItem, getItemDetail } from "../services/item-service.js";
import type { ApiErrorPayload, Item, PageResult } from "@pdca/shared";
import { AppError } from "../lib/errors.js";

managePoolLifecycle();

describe("RLS：租户隔离", () => {
  it("A 租户读不到 B 租户的事项", async () => {
    const a = await createTestContext();
    const b = await createTestContext();

    const bItem = await b.inTenant((db, ctx) =>
      createItem(db, ctx.tenantId, { title: "B 的私密事项" }),
    );

    // service 视角：列表看不到
    await a.inTenant(async (db) => {
      const rows = await listAllItems(db, {});
      expect(rows.map((row) => row.id)).not.toContain(bItem.id);
    });

    // 直接按 id 取详情 → 抛 NOT_FOUND（RLS 下不可见）
    await a.inTenant(async (db) => {
      await expect(getItemDetail(db, bItem.id)).rejects.toBeInstanceOf(AppError);
    });

    // API 视角同样 404
    const res = await requestJson<ApiErrorPayload>(a.app, `/api/items/${bItem.id}`);
    expect(res.status).toBe(404);
  });

  it("跨租户写入被 RLS 拒绝（SQLSTATE 42501）", async () => {
    const a = await createTestContext();
    const b = await createTestContext();

    await expect(
      a.inTenant((db) =>
        db.insert(items).values({
          tenantId: b.tenantId, // 伪造成 B 租户
          title: "越权写入",
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      ),
    ).rejects.toMatchObject({ cause: { code: "42501" } });

    // 跨租户 UPDATE 在 RLS 下静默 0 行（ USING 不满足 → 匹配不到目标行）
    const bRow = await b.inTenant((db, ctx) =>
      createItem(db, ctx.tenantId, { title: "B 待改事项" }),
    );
    await a.inTenant(async (db) => {
      const updated = await db
        .update(items)
        .set({ title: "篡改" })
        .where(eq(items.id, bRow.id))
        .returning();
      expect(updated).toHaveLength(0);
    });
  });

  it("未设置 app.tenant_id 时读不到任何行", async () => {
    const t = await createTestContext();
    await t.inTenant((db, ctx) => createItem(db, ctx.tenantId, { title: "有数据" }));

    const client = await t.pool.connect();
    try {
      const res = await client.query("select id from app.items");
      expect(res.rows).toHaveLength(0);
    } finally {
      client.release();
    }
  });

  it("平台管理员可读全部租户", async () => {
    const a = await createTestContext();
    const b = await createTestContext();

    const aItem = await a.inTenant((db, ctx) => createItem(db, ctx.tenantId, { title: "A 事项" }));
    const bItem = await b.inTenant((db, ctx) => createItem(db, ctx.tenantId, { title: "B 事项" }));

    const seen = await asPlatformAdmin(a, async (db) =>
      (await db.select().from(items)).map((row) => row.id),
    );
    expect(seen).toContain(aItem.id);
    expect(seen).toContain(bItem.id);
  });

  it("API：管理员会话也只看自己的业务数据，账号维护走显式提权", async () => {
    const a = await createTestContext();
    const b = await createTestContext();

    const created = await requestJson<Item>(b.app, "/api/items", {
      method: "POST",
      body: { title: "admin应可见" },
    });
    expect(created.status).toBe(201);

    // 普通用户 a 看不到
    const asMember = await requestJson<PageResult<Item>>(
      a.app,
      "/api/items?q=admin%E5%BA%94%E5%8F%AF%E8%A7%81",
    );
    expect(asMember.body.items.map((item) => item.id)).not.toContain(created.body.id);

    // 同一个 a 用户标记为平台管理员后，业务接口仍然只能看到自己租户的数据
    const adminCtx = await createTestContext({ session: { ...a.user, role: "admin" } });
    const asAdmin = await requestJson<PageResult<Item>>(
      adminCtx.app,
      "/api/items?q=admin%E5%BA%94%E5%8F%AF%E8%A7%81",
    );
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body.items.map((item) => item.id)).not.toContain(created.body.id);

    // 账号维护是唯一的跨租户通道，只能拿到计数，不会返回业务内容
    const preview = await requestJson<{ counts: { items: number } }>(
      adminCtx.app,
      `/api/admin/users/${b.user.id}/deletion-preview`,
    );
    expect(preview.status).toBe(200);
    expect(preview.body.counts.items).toBe(1);
  });
});
