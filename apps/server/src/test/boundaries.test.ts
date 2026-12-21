import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  createTestContext,
  getTestAuthPool,
  getTestPool,
  managePoolLifecycle,
} from "./helpers.js";
import { projects } from "../db/pg/schema.js";
import { createItem } from "../services/item-service.js";

managePoolLifecycle();

describe("架构边界", () => {
  it("业务与项目表在 app，身份表在 auth，不再有 tenancy", async () => {
    const res = await getTestPool().query<{ table_schema: string; table_name: string }>(`
      select n.nspname as table_schema, c.relname as table_name
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind = 'r'
        and n.nspname in ('public','app','tenancy','auth')
        and c.relname <> '_migrations'
      order by 1,2
    `);
    const layout = res.rows.map((row) => `${row.table_schema}.${row.table_name}`);

    expect(layout).toEqual([
      "app.actions",
      "app.admin_audit",
      "app.items",
      "app.logs",
      "app.plan_nodes",
      "app.project_members",
      "app.projects",
      "app.reviews",
      "auth.account",
      "auth.session",
      "auth.user",
      "auth.verification",
    ]);
  });

  it("业务表到项目的外键全部是 RESTRICT", async () => {
    const res = await getTestPool().query<{ delete_rule: string }>(`
      select con.confdeltype as delete_rule
      from pg_constraint con
      join pg_class c on c.oid = con.conrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_class fc on fc.oid = con.confrelid
      join pg_namespace fn on fn.oid = fc.relnamespace
      where con.contype = 'f' and n.nspname = 'app' and fn.nspname = 'app'
        and fc.relname = 'projects' and c.relname in ('items','logs','reviews','actions','plan_nodes')
      order by 1
    `);

    expect(res.rows).toHaveLength(5);
    expect(res.rows.every((row) => row.delete_rule === "r")).toBe(true);
  });

  it("业务表都启用并强制 RLS", async () => {
    const res = await getTestPool().query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(`
      select c.relname, c.relrowsecurity, c.relforcerowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'app' and c.relkind = 'r'
        and c.relname in ('items','logs','reviews','actions','plan_nodes')
      order by c.relname
    `);

    expect(res.rows.map((row) => row.relname)).toEqual([
      "actions",
      "items",
      "logs",
      "plan_nodes",
      "reviews",
    ]);
    expect(res.rows.every((row) => row.relrowsecurity && row.relforcerowsecurity)).toBe(true);
  });

  it("项目有业务数据时，删除项目被数据库拒绝", async () => {
    const t = await createTestContext();
    await t.inProject((db, ctx) => createItem(db, ctx.projectId, { title: "有数据就不能删项目" }));

    const authDb = drizzle(getTestAuthPool());
    await expect(authDb.delete(projects).where(eq(projects.id, t.projectId))).rejects.toMatchObject({
      cause: { code: "23001" },
    });
  });
});
