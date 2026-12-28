import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ROLE_LABELS, type ProjectSummary, type ProjectVisibility } from "@pdca/shared";
import { ApiError, downloadExport, projectsApi } from "../api/client";
import { useProject } from "../lib/project";
import { useToast } from "../lib/toast";
import { Icon, Modal } from "../lib/ui";

export function CreateProjectDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { selectProject } = useProject();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!name.trim()) {
      setError("请输入项目名称");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await projectsApi.create(name.trim());
      queryClient.setQueryData<ProjectSummary[]>(["projects"], (old) => [...(old ?? []), created]);
      selectProject(created.id);
      toast.showToast("项目已创建");
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "创建项目失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="新建项目"
      subtitle="项目是协作与可见性的边界。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" type="button" onClick={onClose}>
            取消
          </button>
          <button
            className="btn btn--primary"
            type="submit"
            form="create-project-form"
            disabled={busy}
          >
            {busy ? "创建中…" : "创建私有项目"}
          </button>
        </>
      }
    >
      <form id="create-project-form" onSubmit={(event) => void submit(event)}>
        {error && <div className="form-error">{error}</div>}
        <label className="form-field">
          <span className="form-label">项目名称</span>
          <input
            className="form-input"
            data-autofocus
            maxLength={100}
            placeholder="例如：Q4 交付改进"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <p className="form-hint">创建后你是项目所有者，可以在项目设置里邀请成员或修改可见性。</p>
      </form>
    </Modal>
  );
}

export function ProjectSettingsDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { currentProject: project, can } = useProject();
  const projectId = project?.id;
  const canUpdateProject = can("project:update");
  const canManageMembers = can("project:members:manage");
  const detail = useQuery({
    queryKey: ["project-detail", projectId],
    queryFn: () => projectsApi.detail(projectId!),
    enabled: Boolean(projectId),
  });
  const [name, setName] = useState(project?.name ?? "");
  const [visibility, setVisibility] = useState<ProjectVisibility>(project?.visibility ?? "private");
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"editor" | "viewer">("viewer");
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!project) return;
    setName(project.name);
    setVisibility(project.visibility);
  }, [project]);

  async function refreshAll(): Promise<void> {
    if (!projectId) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["projects"] }),
      queryClient.invalidateQueries({ queryKey: ["project-detail", projectId] }),
    ]);
  }

  async function saveSettings(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!projectId) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await projectsApi.update(projectId, { name: name.trim(), visibility });
      queryClient.setQueryData<ProjectSummary[]>(["projects"], (old) =>
        old?.map((item) => (item.id === updated.id ? updated : item)),
      );
      await refreshAll();
      toast.showToast("项目已更新");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "保存失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function invite(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!projectId || !email.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const member = await projectsApi.invite(projectId, email.trim(), inviteRole);
      setEmail("");
      if (member.inviteToken) {
        setInviteLink(
          `${window.location.origin}/join?token=${encodeURIComponent(member.inviteToken)}`,
        );
        toast.showToast("邀请链接已生成，请发给对方");
      } else {
        toast.showToast("成员权限已更新");
      }
      await refreshAll();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "邀请失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function copyInviteLink(): Promise<void> {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      toast.showToast("邀请链接已复制");
    } catch {
      window.prompt("复制邀请链接", inviteLink);
    }
  }

  async function exportProject(): Promise<void> {
    if (!projectId) return;
    setBusy(true);
    setError(null);
    try {
      await downloadExport(projectId);
      toast.showToast("当前项目已导出为 JSON");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "导出失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(memberId: string): Promise<void> {
    if (!projectId || !window.confirm("移除这个成员？对方将立即失去项目访问权限。")) return;
    setBusy(true);
    setError(null);
    try {
      await projectsApi.removeMember(projectId, memberId);
      await refreshAll();
      toast.showToast("成员已移除");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "移除失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  const members = detail.data?.members ?? [];

  if (!project) return null;

  return (
    <Modal title="项目设置" subtitle={project.name} onClose={onClose}>
      {error && <div className="form-error">{error}</div>}
      <form onSubmit={(event) => void saveSettings(event)}>
        <div className="settings-section">
          <div className="settings-section__title">基本信息</div>
          <div className="form-field">
            <label className="form-label" htmlFor="settings-project-name">
              项目名称
            </label>
            <input
              id="settings-project-name"
              className="form-input"
              value={name}
              maxLength={100}
              disabled={!canUpdateProject}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="settings-project-visibility">
              可见性
            </label>
            <select
              id="settings-project-visibility"
              className="form-select"
              value={visibility}
              disabled={!canUpdateProject}
              onChange={(event) => setVisibility(event.target.value as ProjectVisibility)}
            >
              <option value="private">私有（仅自己）</option>
              <option value="shared">共享（指定成员）</option>
            </select>
          </div>
          {canUpdateProject && (
            <button className="btn btn--primary btn--small" type="submit" disabled={busy}>
              保存
            </button>
          )}
          {!canUpdateProject && <p className="form-hint">只有项目所有者可以修改项目或管理成员。</p>}
        </div>
      </form>

      <div className="settings-section">
        <div className="settings-section__title">成员</div>
        {detail.isPending ? (
          <p className="form-hint">正在载入成员…</p>
        ) : (
          <div className="member-list">
            {members.map((member) => (
              <div className="member-row" key={member.id}>
                <span className={`activity-ico ${member.role === "owner" ? "amber" : "indigo"}`}>
                  <Icon name="users" />
                </span>
                <div className="member-row__main">
                  <strong>{member.email}</strong>
                  <small>
                    {ROLE_LABELS[member.role]}
                    {member.userId ? "" : " · 待接受邀请"}
                  </small>
                </div>
                {canManageMembers && member.role !== "owner" && (
                  <button
                    className="btn btn--text btn--small"
                    type="button"
                    disabled={busy}
                    onClick={() => void removeMember(member.id)}
                  >
                    移除
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {canManageMembers && (
          <form className="invite-form" onSubmit={(event) => void invite(event)}>
            <label className="form-field invite-form__email">
              <span className="form-label">添加成员</span>
              <input
                className="form-input"
                type="email"
                placeholder="成员邮箱"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="form-field invite-form__role">
              <span className="form-label">权限</span>
              <select
                className="form-select"
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value as "editor" | "viewer")}
              >
                <option value="viewer">只读</option>
                <option value="editor">可编辑</option>
              </select>
            </label>
            <button className="btn btn--small" type="submit" disabled={busy || !email.trim()}>
              添加
            </button>
          </form>
        )}
        {inviteLink && (
          <div style={{ marginTop: 12 }}>
            <p className="form-hint">请把下面的链接发给对方；链接 7 天内有效，只能使用一次。</p>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className="form-input"
                readOnly
                value={inviteLink}
                onFocus={(event) => event.target.select()}
              />
              <button
                className="btn btn--small"
                type="button"
                onClick={() => void copyInviteLink()}
              >
                复制
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="settings-section">
        <div className="settings-section__title">数据</div>
        <p className="form-hint">导出当前项目的目标、任务、检查、评论、工时和动态，格式为 JSON。</p>
        <button
          className="btn btn--small"
          type="button"
          disabled={busy}
          onClick={() => void exportProject()}
        >
          <Icon name="download" /> 导出项目数据
        </button>
      </div>
    </Modal>
  );
}
