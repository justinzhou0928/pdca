import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { AdminProject } from "@pdca/shared";
import { ApiError, adminApi } from "../../api/client";
import { formatDateTime } from "../../lib/format";
import { useToast } from "../../lib/toast";
import { ErrorPanel, Icon, Loading } from "../../lib/ui";
import { PageHero } from "../../components/PageHero";
import { AdminTransferDialog } from "./AdminTransferDialog";

type Tab = "projects" | "users" | "audit";

const TABS: Array<{ value: Tab; label: string }> = [
  { value: "projects", label: "admin.tabs.projects" },
  { value: "users", label: "admin.tabs.users" },
  { value: "audit", label: "admin.tabs.audit" },
];

const AUDIT_ACTIONS: Record<string, string> = {
  "project.archive": "admin.audit.actionProjectArchive",
  "project.restore": "admin.audit.actionProjectRestore",
  "project.transfer.requested": "admin.audit.actionTransferRequested",
  "project.transfer.accepted": "admin.audit.actionTransferAccepted",
};

export function AdminPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("projects");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [transfer, setTransfer] = useState<AdminProject | null>(null);

  const overview = useQuery({ queryKey: ["admin", "overview"], queryFn: adminApi.overview });
  const users = useQuery({
    queryKey: ["admin", "users"],
    queryFn: adminApi.users,
    enabled: tab === "users",
  });
  const projects = useQuery({
    queryKey: ["admin", "projects"],
    queryFn: adminApi.projects,
    enabled: tab === "projects",
  });
  const audit = useQuery({
    queryKey: ["admin", "audit"],
    queryFn: adminApi.audit,
    enabled: tab === "audit",
  });

  async function refresh(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin"] }),
      // 归档/恢复会改变项目切换器；当前项目被归档时 ProjectProvider 也会清理旧路由缓存。
      queryClient.invalidateQueries({ queryKey: ["projects"] }),
    ]);
  }

  async function toggleArchived(project: AdminProject): Promise<void> {
    setBusyId(project.id);
    try {
      await adminApi.setArchived(project.id, !project.archived);
      await refresh();
      toast.showToast(project.archived ? t("admin.toast.restored") : t("admin.toast.archived"));
    } catch (cause) {
      toast.showToast(cause instanceof ApiError ? cause.message : t("admin.toast.actionFailed"));
    } finally {
      setBusyId(null);
    }
  }

  const activeQuery = tab === "projects" ? projects : tab === "users" ? users : audit;
  const firstError = overview.error ?? activeQuery.error;
  if (firstError) {
    return (
      <ErrorPanel
        message={t("admin.loadFailed", { message: firstError.message })}
        onRetry={() => {
          void overview.refetch();
          void activeQuery.refetch();
        }}
      />
    );
  }
  if (overview.isPending) return <Loading />;

  const stats = overview.data ?? { users: 0, projects: 0, sharedProjects: 0, archivedProjects: 0 };

  return (
    <div className="page">
      <PageHero
        icon="settings"
        eyebrow={t("admin.eyebrow")}
        title={t("admin.title")}
        subtitle={t("admin.subtitle")}
      />

      <div className="stat-row" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
        <div className="card stat-card">
          <span className="stat-card__icon tone-indigo">
            <Icon name="users" />
          </span>
          <div className="stat-card__copy">
            <span>{t("admin.stats.users")}</span>
            <strong>{stats.users}</strong>
          </div>
        </div>
        <div className="card stat-card">
          <span className="stat-card__icon tone-green">
            <Icon name="target" />
          </span>
          <div className="stat-card__copy">
            <span>{t("admin.stats.activeProjects")}</span>
            <strong>{stats.projects}</strong>
          </div>
        </div>
        <div className="card stat-card">
          <span className="stat-card__icon tone-blue">
            <Icon name="users" />
          </span>
          <div className="stat-card__copy">
            <span>{t("admin.stats.sharedProjects")}</span>
            <strong>{stats.sharedProjects}</strong>
          </div>
        </div>
        <div className="card stat-card">
          <span className="stat-card__icon tone-amber">
            <Icon name="folder" />
          </span>
          <div className="stat-card__copy">
            <span>{t("admin.stats.archivedProjects")}</span>
            <strong>{stats.archivedProjects}</strong>
          </div>
        </div>
      </div>

      <div className="filter-bar">
        {TABS.map((item) => (
          <button
            key={item.value}
            type="button"
            className={`filter-chip${tab === item.value ? " is-active" : ""}`}
            onClick={() => setTab(item.value)}
          >
            {t(item.label)}
          </button>
        ))}
      </div>

      {tab === "projects" && (
        <section className="card table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("admin.projects.project")}</th>
                <th>{t("admin.projects.owner")}</th>
                <th>{t("admin.projects.members")}</th>
                <th>{t("admin.projects.visibility")}</th>
                <th>{t("admin.projects.updated")}</th>
                <th>{t("admin.projects.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {projects.isPending && (
                <tr>
                  <td colSpan={6}>
                    <div className="empty-panel">{t("admin.projects.loading")}</div>
                  </td>
                </tr>
              )}
              {projects.data?.map((project) => (
                <tr key={project.id}>
                  <td>
                    <span className="cell-main">{project.name}</span>
                    {project.archived && (
                      <span className="cell-sub">{t("admin.projects.archived")}</span>
                    )}
                  </td>
                  <td>{project.ownerEmail}</td>
                  <td>{project.memberCount}</td>
                  <td>
                    {project.visibility === "shared"
                      ? t("admin.projects.shared")
                      : t("admin.projects.private")}
                  </td>
                  <td>{formatDateTime(project.updatedAt)}</td>
                  <td>
                    <span style={{ display: "inline-flex", gap: 6 }}>
                      <button
                        className="btn btn--small"
                        type="button"
                        disabled={project.archived}
                        onClick={() => setTransfer(project)}
                      >
                        {t("admin.projects.transfer")}
                      </button>
                      <button
                        className="btn btn--small"
                        type="button"
                        disabled={busyId === project.id}
                        onClick={() => void toggleArchived(project)}
                      >
                        {project.archived
                          ? t("admin.projects.restore")
                          : t("admin.projects.archive")}
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === "users" && (
        <section className="card table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("admin.users.email")}</th>
                <th>{t("admin.users.name")}</th>
                <th>{t("admin.users.role")}</th>
                <th>{t("admin.users.projectCount")}</th>
                <th>{t("admin.users.created")}</th>
              </tr>
            </thead>
            <tbody>
              {users.isPending && (
                <tr>
                  <td colSpan={5}>
                    <div className="empty-panel">{t("admin.users.loading")}</div>
                  </td>
                </tr>
              )}
              {users.data?.map((user) => (
                <tr key={user.id}>
                  <td>
                    <span className="cell-main">{user.email}</span>
                  </td>
                  <td>{user.name}</td>
                  <td>
                    <span
                      className={`status-pill tone-${user.role === "admin" ? "amber" : "slate"}`}
                    >
                      {user.role === "admin" ? t("admin.users.admin") : t("admin.users.user")}
                    </span>
                  </td>
                  <td>{user.projectCount}</td>
                  <td>{formatDateTime(user.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === "audit" && (
        <section className="card table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("admin.audit.time")}</th>
                <th>{t("admin.audit.actor")}</th>
                <th>{t("admin.audit.action")}</th>
                <th>{t("admin.audit.target")}</th>
              </tr>
            </thead>
            <tbody>
              {audit.isPending && (
                <tr>
                  <td colSpan={4}>
                    <div className="empty-panel">{t("admin.audit.loading")}</div>
                  </td>
                </tr>
              )}
              {audit.data?.length === 0 && (
                <tr>
                  <td colSpan={4}>
                    <div className="empty-panel">{t("admin.audit.empty")}</div>
                  </td>
                </tr>
              )}
              {audit.data?.map((entry) => (
                <tr key={entry.id}>
                  <td>{formatDateTime(entry.createdAt)}</td>
                  <td>{entry.actorEmail}</td>
                  <td>
                    {AUDIT_ACTIONS[entry.action] ? t(AUDIT_ACTIONS[entry.action]!) : entry.action}
                  </td>
                  <td>
                    {entry.targetType === "project"
                      ? t("admin.audit.targetProject")
                      : entry.targetType}
                    :{entry.targetId.slice(0, 8)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {transfer && <AdminTransferDialog project={transfer} onClose={() => setTransfer(null)} />}
    </div>
  );
}
