import { describe, expect, it } from "vitest";
import { createTestContext, getTestPool, managePoolLifecycle } from "./helpers.js";
import { createItem } from "../services/item-service.js";

managePoolLifecycle();

describe("架构边界", () => {
  it("业务表在 app，租户表在 tenancy，身份表在 auth", async () => {
    const legacySchema = await getTestPool().query("select nspname from pg_namespace where nspname = 'drizzle'");
    expect(legacySchema.rows).toHaveLength(0);

    const res = await getTestPool().query<{ table_schema: string; table_name: string }>(`
      select table_schema, table_name
      from information_schema.tables
      where table_schema in ('public','app','tenancy','auth')
        and table_name <> '_migrations'
      order by 1,2
    `);
    const layout = res.rows.map((row) => `${row.table_schema}.${row.table_name}`);

    expect(layout).toEqual([
      "app.actions",
      "app.items",
      "app.logs",
      "app.reviews",
      "auth.account",
      "auth.session",
      "auth.user",
      "auth.verification",
      "tenancy.invitation",
      "tenancy.member",
      "tenancy.organization",
    ]);
  });

  it("业务表到租户的外键全部是 RESTRICT", async () => {
    const res = await getTestPool().query<{ from_table: string; delete_rule: string }>(`
      select n.nspname || '.' || c.relname as from_table, con.confdeltype as delete_rule
      from pg_constraint con
      join pg_class c on c.oid = con.conrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_class fc on fc.oid = con.confrelid
      join pg_namespace fn on fn.oid = fc.relnamespace
      where con.contype = 'f' and n.nspname = 'app' and fn.nspname = 'tenancy'
      order by 1
    `);

    expect(res.rows).toHaveLength(4);
    expect(res.rows.every((row) => row.delete_rule === "r")).toBe(true);
  });

  it("app 的四张业务表都启用并强制 RLS", async () => {
    const res = await getTestPool().query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(`
      select c.relname, c.relrowsecurity, c.relforcerowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'app' and c.relkind = 'r' and c.relname <> '_migrations'
      order by c.relname
    `);

    expect(res.rows.map((row) => row.relname)).toEqual(["actions", "items", "logs", "reviews"]);
    expect(res.rows.every((row) => row.relrowsecurity && row.relforcerowsecurity)).toBe(true);
  });

  it("租户有业务数据时，删除 organization 被数据库拒绝", async () => {
    const t = await createTestContext();
    await t.inTenant((db, ctx) => createItem(db, ctx.tenantId, { title: "有数据就不能删租户" }));

    await expect(
      t.pool.query("delete from tenancy.organization where id = $1", [t.tenantId]),
    ).rejects.toMatchObject({ code: "23001" });
  });
});
