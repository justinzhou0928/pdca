import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../test/database.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;

let db: TestDatabase;

describe("migration contract", () => {
  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.cleanup();
  });

  it("keeps the remediation constraints on a fresh database", async () => {
    const columns = await db.pool.query<{
      table_name: string;
      column_name: string;
      is_nullable: string;
    }>(
      `select table_name, column_name, is_nullable
         from information_schema.columns
        where table_schema = 'app'
          and (
            (table_name = 'recurring_task_series' and column_name = 'materialized_until')
            or (table_name = 'check_ins' and column_name = 'client_request_id')
          )`,
    );
    expect(columns.rows).toEqual(
      expect.arrayContaining([
        {
          table_name: "recurring_task_series",
          column_name: "materialized_until",
          is_nullable: "NO",
        },
        { table_name: "check_ins", column_name: "client_request_id", is_nullable: "YES" },
      ]),
    );

    const indexes = await db.pool.query<{ indexname: string; indexdef: string }>(
      `select indexname, indexdef
         from pg_indexes
        where schemaname = 'app'
          and indexname in ('check_ins_objective_request_uidx', 'reminders_schedule_uidx')
        order by indexname`,
    );
    expect(indexes.rows.map((row) => row.indexname)).toEqual([
      "check_ins_objective_request_uidx",
      "reminders_schedule_uidx",
    ]);
    const checkInIndex = indexes.rows.find(
      (row) => row.indexname === "check_ins_objective_request_uidx",
    );
    expect(checkInIndex?.indexdef).toContain("UNIQUE INDEX");
    expect(checkInIndex?.indexdef).toContain("(objective_id, client_request_id)");
    const reminderIndex = indexes.rows.find((row) => row.indexname === "reminders_schedule_uidx");
    expect(reminderIndex?.indexdef).toContain("UNIQUE INDEX");
    expect(reminderIndex?.indexdef).toContain("(work_item_id, user_id, offset_minutes)");

    const foreignKey = await db.pool.query<{ delete_action: string; referenced_table: string }>(
      `select confdeltype::text as delete_action, referenced.relname as referenced_table
         from pg_constraint constraint_row
         join pg_class referenced on referenced.oid = constraint_row.confrelid
        where constraint_row.conname = 'activities_objective_fk'
          and constraint_row.conrelid = 'app.activities'::regclass`,
    );
    expect(foreignKey.rows).toEqual([{ delete_action: "c", referenced_table: "objectives" }]);

    const transferTable = await db.pool.query<{ table_name: string | null }>(
      `select to_regclass('app.project_ownership_transfers')::text as table_name`,
    );
    expect(transferTable.rows[0]?.table_name).toBe("app.project_ownership_transfers");

    const transferIndexes = await db.pool.query<{ indexname: string }>(
      `select indexname
         from pg_indexes
        where schemaname = 'app'
          and indexname in ('project_ownership_transfers_project_idx', 'project_ownership_transfers_target_idx')
        order by indexname`,
    );
    expect(transferIndexes.rows.map((row) => row.indexname)).toEqual([
      "project_ownership_transfers_project_idx",
      "project_ownership_transfers_target_idx",
    ]);
  });
});
