import { describe, expect, it } from "vitest";
import { createTestContext, managePoolLifecycle, requestJson } from "../test/helpers.js";
import type { AdminProject } from "../services/admin-service.js";
import type { ProjectSummary } from "../services/project-service.js";

managePoolLifecycle();

interface ApiError {
  error: { code: string };
}

describe("平台管理员", () => {
  it("普通用户不能访问平台管理接口", async () => {
    const { app } = await createTestContext();
    const res = await requestJson<ApiError>(app, "/api/admin/overview");
    expect(res.status).toBe(403);
  });

  it("管理员可以归档与恢复项目，归档后 owner 立即失去访问", async () => {
    const owner = await createTestContext();
    const admin = await createTestContext({ role: "admin" });
    const path = `/api/admin/projects/${owner.projectId}`;

    const archived = await requestJson<AdminProject>(admin.app, `${path}/archive`, { method: "POST" });
    expect(archived.status).toBe(200);
    expect(archived.body.archived).toBe(true);

    const denied = await requestJson<ApiError>(owner.app, "/api/items", { projectId: owner.projectId });
    expect(denied.status).toBe(403);

    const projects = await requestJson<AdminProject[]>(admin.app, "/api/admin/projects");
    expect(projects.body.find((project) => project.id === owner.projectId)?.archived).toBe(true);

    const restored = await requestJson<AdminProject>(admin.app, `${path}/restore`, { method: "POST" });
    expect(restored.status).toBe(200);
    expect(restored.body.archived).toBe(false);

    const allowed = await requestJson<unknown>(owner.app, "/api/items", { projectId: owner.projectId });
    expect(allowed.status).toBe(200);
  });

  it("管理员可以转让 owner，原 owner 保留为可访问的 editor", async () => {
    const owner = await createTestContext();
    const target = await createTestContext();
    const admin = await createTestContext({ role: "admin" });

    const res = await requestJson<AdminProject>(
      admin.app,
      `/api/admin/projects/${owner.projectId}/transfer`,
      { method: "POST", body: { email: target.user.email } },
    );
    expect(res.status).toBe(200);
    expect(res.body.ownerEmail).toBe(target.user.email);
    expect(res.body.visibility).toBe("shared");

    const targetProjects = await requestJson<ProjectSummary[]>(target.app, "/api/projects");
    expect(targetProjects.body.find((project) => project.id === owner.projectId)?.role).toBe("owner");

    const ownerProjects = await requestJson<ProjectSummary[]>(owner.app, "/api/projects");
    expect(ownerProjects.body.find((project) => project.id === owner.projectId)?.role).toBe("editor");

    const audit = await requestJson<Array<{ action: string }>>(admin.app, "/api/admin/audit");
    expect(audit.body.some((entry) => entry.action === "project.transfer")).toBe(true);
  });
});