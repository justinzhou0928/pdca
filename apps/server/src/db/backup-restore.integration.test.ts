import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../test/database.js";
import { seedTestUser } from "../test/app.js";
import { listProjects, createProject } from "../modules/access/service.js";

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;

let original: TestDatabase;
let restoredRoot: string;
let restoredDir: string;
let userId: string;
let userEmail: string;
let projectId: string;

describe.skipIf(Boolean(process.env.PDCA_TEST_DATABASE_URL?.trim()))(
  "PGlite file backup and restore",
  () => {
    beforeAll(async () => {
      original = await createTestDatabase();
      const sourceDir = process.env.PDCA_DATA_DIR!;
      const user = await seedTestUser(original.pool, "backup-restore@example.com");
      userId = user.id;
      userEmail = user.email;
      const project = await createProject(original.pool, user, "备份恢复验证项目");
      projectId = project.id;
      // Stop all writers, then copy the stopped data directory exactly as the runbook does.
      const { closePool } = await import("../infra/db.js");
      await closePool();
      restoredRoot = mkdtempSync(join(tmpdir(), "pdca-restore-"));
      restoredDir = join(restoredRoot, "pglite");
      cpSync(sourceDir, restoredDir, { recursive: true });
      await original.cleanup();
    });

    afterAll(async () => {
      const { closePool } = await import("../infra/db.js");
      await closePool();
      if (restoredRoot) rmSync(restoredRoot, { recursive: true, force: true });
    });

    it("reopens a copied data directory and keeps project membership intact", async () => {
      process.env.PDCA_DATA_DIR = restoredDir;
      delete process.env.DATABASE_URL;
      const { getPool } = await import("../infra/db.js");
      const { runMigrations } = await import("../db/pg/migrate.js");
      const first = getPool();
      await first.exclusive(() => runMigrations(first));

      const verifiedUser = { id: userId, email: userEmail, name: "backup-restore", role: null };
      const projects = await listProjects(first, verifiedUser);
      expect(projects.map((project) => project.id)).toContain(projectId);
      const counts = await first.query<{ members: string | number; projects: string | number }>(
        `select (select count(*) from app.project_members where project_id = $1) as members,
                (select count(*) from app.projects where id = $1) as projects`,
        [projectId],
      );
      expect(
        counts.rows.map((row) => ({
          members: Number(row.members),
          projects: Number(row.projects),
        })),
      ).toEqual([{ members: 1, projects: 1 }]);

      // A second close/reopen with migrations is the ordinary upgrade/restart path.
      const { closePool } = await import("../infra/db.js");
      await closePool();
      const second = getPool();
      await second.exclusive(() => runMigrations(second));
      const reopened = await listProjects(second, verifiedUser);
      expect(reopened.find((project) => project.id === projectId)?.name).toBe("备份恢复验证项目");
      expect(reopened.map((project) => project.id)).not.toContain(
        "00000000-0000-0000-0000-000000000000",
      );
    });
  },
);
