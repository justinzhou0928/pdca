import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../test/database.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;

let db: TestDatabase;

describe("database exclusive leasess", () => {
  beforeAll(async () => {
    db = await createTestDatabase();
    await db.pool.exclusive(() =>
      db.pool.query("create table if not exists app.integration_lock_probe (value text not null)"),
    );
  });

  afterAll(async () => {
    await db.pool.exclusive(() =>
      db.pool.query("drop table if exists app.integration_lock_probe"),
    );
    await db.cleanup();
  });

  it("serializes PGlite transactions so one rollback cannot discard another operation's write", async () => {
    await db.pool.exclusive(() => db.pool.query("delete from app.integration_lock_probe"));
    let firstStarted: (() => void) | undefined;
    const entered = new Promise<void>((resolve) => {
      firstStarted = resolve;
    });
    let releaseFirst: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = db.pool.exclusive(async () => {
      await db.pool.transaction(async (tx) => {
        await tx.execute(sql`insert into app.integration_lock_probe (value) values ('committed')`);
        firstStarted?.();
        await gate;
      });
    });
    await entered;
    let secondEntered = false;
    const second = db.pool.exclusive(async () => {
      secondEntered = true;
      await db.pool.transaction(async (tx) => {
        await tx.execute(sql`insert into app.integration_lock_probe (value) values ('rolled-back')`);
        throw new Error("simulated rollback");
      });
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
    // PGlite has one connection, so its exclusive lease must hold the second operation
    // back. External PostgreSQL has independent connections/transactions and by design
    // runs the second operation immediately; the rollback must still stay isolated.
    if (db.pool.embedded) expect(secondEntered).toBe(false);
    releaseFirst?.();
    await first;
    await expect(second).rejects.toThrow("simulated rollback");

    const rows = await db.pool.exclusive(() =>
      db.pool.query<{ value: string }>("select value from app.integration_lock_probe order by value"),
    );
    expect(rows.rows.map((row) => row.value)).toEqual(["committed"]);
  });
});
