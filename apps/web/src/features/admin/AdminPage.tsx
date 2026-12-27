import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AdminProject } from "@pdca/shared";
import { ApiError, adminApi } from "../../api/client";
import { formatDateTime } from "../../lib/format";
import { useToast } from "../../lib/toast";
import { ErrorPanel, Icon, Loading, Modal } from "../../lib/ui";

type Tab = "projects" | "users" | "audit";

const TABS: Array<{ value: Tab; label: string }> = [
  { value: "projects", label: "项目" },
  { value: "users", label: "用户" },
  { value: "audit", label: "操作记录" },
];

export function AdminPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("projects");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [transfer, setTransfer] = useState<AdminProject | null>(null);
  const [transferEmail, setTransferEmail] = useState("");
  const [transferError, setTransferError] = useState<string | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);

  const overview = useQuery({ queryKey: ["admin", "overview"], queryFn: adminApi.overview });
  const users = useQuery({ queryKey: ["admin", "users"], queryFn: adminApi.users });
  const projects = useQuery({ queryKey: ["admin", "projects"], queryFn: adminApi.projects });
  const audit = useQuery({ queryKey: ["admin", "audit"], queryFn: adminApi.audit });

  async function refresh(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: ["admin"] });
  }

  async function toggleArchived(project: AdminProject): Promise<void> {
    setBusyId(project.id);
    try {
      await adminApi.setArchived(project.id, !project.archived);
      await refresh();
      toast.showToast(project.archived ? "项目已恢复" : "项目已归档");
    } catch (cause) {
      toast.showToast(cause instanceof ApiError ? cause.message : "操作失败，请重试");
    } finally {
      setBusyId(null);
    }
  }

  async function submitTransfer(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!transfer) return;
    setTransferBusy(true);
    setTransferError(null);
    try {
      await adminApi.transfer(transfer.id, transferEmail.trim());
      setTransfer(null);
      setTransferEmail("");
      await refresh();
      toast.showToast("项目所有者已转让");
    } catch (cause) {
      setTransferError(cause instanceof ApiError ? cause.message : "转让失败，请重试");
    } finally {
      setTransferBusy(false);
    }
  }

  const firstError = overview.error ?? users.error ?? projects.error ?? audit.error;
  if (firstError) {
    return (
      <ErrorPanel
        message={`平台数据加载失败：${firstError.message}`}
        onRetry={() => {
          void overview.refetch();
          void users.refetch();
          void projects.refetch();
          void audit.refetch();
        }}
      />
    );
  }
  if (overview.isPending || projects.isPending || users.isPending || audit.isPending) return <Loading />;

  const stats = overview.data ?? { users: 0, projects: 0, sharedProjects: 0, archivedProjects: 0 };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">平台管理 · Platform</div>
          <h1>平台管理</h1>
          <p className="page-subtitle">查看用户与项目元数据，归档恢复项目、转让所有者，并留下操作审计。不读取业务正文。</p>
        </div>
      </div>

      <div className="stat-row" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
        <div className="card stat-card"><span className="stat-card__icon tone-indigo"><Icon name="users" /></span><div className="stat-card__copy"><span>用户</span><strong>{stats.users}</strong></div></div>
        <div className="card stat-card"><span className="stat-card__icon tone-green"><Icon name="target" /></span><div className="stat-card__copy"><span>活跃项目</span><strong>{stats.projects}</strong></div></div>
        <div className="card stat-card"><span className="stat-card__icon tone-blue"><Icon name="users" /></span><div className="stat-card__copy"><span>共享项目</span><strong>{stats.sharedProjects}</strong></div></div>
        <div className="card stat-card"><span className="stat-card__icon tone-amber"><Icon name="folder" /></span><div className="stat-card__copy"><span>已归档项目</span><strong>{stats.archivedProjects}</strong></div></div>
      </div>

      <div className="filter-bar">
        {TABS.map((item) => (
          <button key={item.value} type="button" className={`filter-chip${tab === item.value ? " is-active" : ""}`} onClick={() => setTab(item.value)}>
            {item.label}
          </button>
        ))}
      </div>

      {tab === "projects" && (
        <section className="card table-card">
          <table className="data-table">
            <thead><tr><th>项目</th><th>所有者</th><th>成员</th><th>可见性</th><th>更新时间</th><th>操作</th></tr></thead>
            <tbody>
              {projects.data?.map((project) => (
                <tr key={project.id}>
                  <td><span className="cell-main">{project.name}</span>{project.archived && <span className="cell-sub">已归档</span>}</td>
                  <td>{project.ownerEmail}</td>
                  <td>{project.memberCount}</td>
                  <td>{project.visibility === "shared" ? "共享" : "私有"}</td>
                  <td>{formatDateTime(project.updatedAt)}</td>
                  <td>
                    <span style={{ display: "inline-flex", gap: 6 }}>
                      <button className="btn btn--small" type="button" onClick={() => { setTransfer(project); setTransferEmail(""); setTransferError(null); }}>转让</button>
                      <button className="btn btn--small" type="button" disabled={busyId === project.id} onClick={() => void toggleArchived(project)}>
                        {project.archived ? "恢复" : "归档"}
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
            <thead><tr><th>邮箱</th><th>姓名</th><th>平台角色</th><th>项目数</th><th>创建时间</th></tr></thead>
            <tbody>
              {users.data?.map((user) => (
                <tr key={user.id}>
                  <td><span className="cell-main">{user.email}</span></td>
                  <td>{user.name}</td>
                  <td><span className={`status-pill tone-${user.role === "admin" ? "amber" : "slate"}`}>{user.role === "admin" ? "管理员" : "用户"}</span></td>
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
            <thead><tr><th>时间</th><th>操作者</th><th>动作</th><th>目标</th></tr></thead>
            <tbody>
              {audit.data?.length === 0 && <tr><td colSpan={4}><div className="empty-panel">还没有平台操作记录。</div></td></tr>}
              {audit.data?.map((entry) => (
                <tr key={entry.id}>
                  <td>{formatDateTime(entry.createdAt)}</td>
                  <td>{entry.actorEmail}</td>
                  <td>{entry.action}</td>
                  <td>{entry.targetType}:{entry.targetId.slice(0, 8)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {transfer && (
        <Modal
          title="转让项目所有者"
          subtitle={`${transfer.name} · 当前所有者 ${transfer.ownerEmail}`}
          onClose={() => setTransfer(null)}
          small
          footer={
            <>
              <button className="btn btn--ghost" type="button" onClick={() => setTransfer(null)}>取消</button>
              <button className="btn btn--primary" type="submit" form="transfer-form" disabled={transferBusy}>{transferBusy ? "转让中…" : "确认转让"}</button>
            </>
          }
        >
          <form id="transfer-form" onSubmit={(event) => void submitTransfer(event)}>
            {transferError && <div className="form-error">{transferError}</div>}
            <label className="form-field">
              <span className="form-label">新所有者邮箱</span>
              <input className="form-input" autoFocus type="email" required placeholder="new-owner@example.com" value={transferEmail} onChange={(event) => setTransferEmail(event.target.value)} />
            </label>
            <p className="form-hint">对方必须已经至少登录过一次。转让后，原所有者会保留为可访问的编辑者。</p>
          </form>
        </Modal>
      )}
    </div>
  );
}
