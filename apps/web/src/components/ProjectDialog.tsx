import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ProjectSummary, ProjectVisibility } from "@pdca/shared";
import { ApiError, downloadExport, projectsApi } from "../api/client";
import { useProject } from "../lib/project";
import { useToast } from "../lib/toast";
import { Icon, Modal } from "../lib/ui";

export function CreateProjectDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { selectProject } = useProject();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!name.trim()) {
      setError(t("shell.createProject.nameRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await projectsApi.create(name.trim());
      queryClient.setQueryData<ProjectSummary[]>(["projects"], (old) => [...(old ?? []), created]);
      selectProject(created.id);
      toast.showToast(t("shell.createProject.created"));
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("shell.createProject.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t("shell.createProject.title")}
      subtitle={t("shell.createProject.subtitle")}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" type="button" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button
            className="btn btn--primary"
            type="submit"
            form="create-project-form"
            disabled={busy}
          >
            {busy ? t("shell.createProject.creating") : t("shell.createProject.submit")}
          </button>
        </>
      }
    >
      <form id="create-project-form" onSubmit={(event) => void submit(event)}>
        {error && <div className="form-error">{error}</div>}
        <label className="form-field">
          <span className="form-label">{t("shell.createProject.nameLabel")}</span>
          <input
            className="form-input"
            data-autofocus
            maxLength={100}
            placeholder={t("shell.createProject.namePlaceholder")}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <p className="form-hint">{t("shell.createProject.hint")}</p>
      </form>
    </Modal>
  );
}

export function ProjectSettingsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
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
      toast.showToast(t("shell.projectSettings.updated"));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("shell.projectSettings.saveFailed"));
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
        toast.showToast(t("shell.projectSettings.inviteCreated"));
      } else {
        toast.showToast(t("shell.projectSettings.roleUpdated"));
      }
      await refreshAll();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("shell.projectSettings.inviteFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function copyInviteLink(): Promise<void> {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      toast.showToast(t("shell.projectSettings.linkCopied"));
    } catch {
      window.prompt(t("shell.projectSettings.copyLink"), inviteLink);
    }
  }

  async function exportProject(): Promise<void> {
    if (!projectId) return;
    setBusy(true);
    setError(null);
    try {
      await downloadExport(projectId);
      toast.showToast(t("shell.projectSettings.exported"));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("shell.projectSettings.exportFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(memberId: string): Promise<void> {
    if (!projectId || !window.confirm(t("shell.projectSettings.removeConfirm"))) return;
    setBusy(true);
    setError(null);
    try {
      await projectsApi.removeMember(projectId, memberId);
      await refreshAll();
      toast.showToast(t("shell.projectSettings.memberRemoved"));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("shell.projectSettings.removeFailed"));
    } finally {
      setBusy(false);
    }
  }

  const members = detail.data?.members ?? [];

  if (!project) return null;

  return (
    <Modal title={t("shell.projectSettings.title")} subtitle={project.name} onClose={onClose}>
      {error && <div className="form-error">{error}</div>}
      <form onSubmit={(event) => void saveSettings(event)}>
        <div className="settings-section">
          <div className="settings-section__title">{t("shell.projectSettings.basic")}</div>
          <div className="form-field">
            <label className="form-label" htmlFor="settings-project-name">
              {t("shell.projectSettings.nameLabel")}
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
              {t("shell.projectSettings.visibilityLabel")}
            </label>
            <select
              id="settings-project-visibility"
              className="form-select"
              value={visibility}
              disabled={!canUpdateProject}
              onChange={(event) => setVisibility(event.target.value as ProjectVisibility)}
            >
              <option value="private">{t("shell.projectSettings.private")}</option>
              <option value="shared">{t("shell.projectSettings.shared")}</option>
            </select>
          </div>
          {canUpdateProject && (
            <button className="btn btn--primary btn--small" type="submit" disabled={busy}>
              {t("common.save")}
            </button>
          )}
          {!canUpdateProject && <p className="form-hint">{t("shell.projectSettings.ownerOnly")}</p>}
        </div>
      </form>

      <div className="settings-section">
        <div className="settings-section__title">{t("shell.projectSettings.members")}</div>
        {detail.isPending ? (
          <p className="form-hint">{t("shell.projectSettings.loadingMembers")}</p>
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
                    {t(`role.${member.role}`)}
                    {member.userId ? "" : ` · ${t("shell.projectSettings.pendingInvite")}`}
                  </small>
                </div>
                {canManageMembers && member.role !== "owner" && (
                  <button
                    className="btn btn--text btn--small"
                    type="button"
                    disabled={busy}
                    onClick={() => void removeMember(member.id)}
                  >
                    {t("shell.projectSettings.remove")}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {canManageMembers && (
          <form className="invite-form" onSubmit={(event) => void invite(event)}>
            <label className="form-field invite-form__email">
              <span className="form-label">{t("shell.projectSettings.addMember")}</span>
              <input
                className="form-input"
                type="email"
                placeholder={t("shell.projectSettings.memberEmail")}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="form-field invite-form__role">
              <span className="form-label">{t("shell.projectSettings.permission")}</span>
              <select
                className="form-select"
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value as "editor" | "viewer")}
              >
                <option value="viewer">{t("shell.projectSettings.readOnly")}</option>
                <option value="editor">{t("shell.projectSettings.canEdit")}</option>
              </select>
            </label>
            <button className="btn btn--small" type="submit" disabled={busy || !email.trim()}>
              {t("shell.projectSettings.add")}
            </button>
          </form>
        )}
        {inviteLink && (
          <div style={{ marginTop: 12 }}>
            <p className="form-hint">{t("shell.projectSettings.linkHint")}</p>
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
                {t("shell.projectSettings.copy")}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="settings-section">
        <div className="settings-section__title">{t("shell.projectSettings.data")}</div>
        <p className="form-hint">{t("shell.projectSettings.exportHint")}</p>
        <button
          className="btn btn--small"
          type="button"
          disabled={busy}
          onClick={() => void exportProject()}
        >
          <Icon name="download" /> {t("shell.projectSettings.export")}
        </button>
      </div>
    </Modal>
  );
}
