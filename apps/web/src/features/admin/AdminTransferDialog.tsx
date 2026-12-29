import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { AdminProject, OwnershipTransferInvitation } from "@pdca/shared";
import { ApiError, adminApi } from "../../api/client";
import { formatDateTime } from "../../lib/format";
import { useToast } from "../../lib/toast";
import { Modal } from "../../lib/ui";

export function buildTransferLink(
  invitation: OwnershipTransferInvitation,
  origin: string = window.location.origin,
): string {
  const params = new URLSearchParams({
    token: invitation.token,
    project: invitation.projectName,
    account: invitation.targetEmail,
    expires: String(invitation.expiresAt),
  });
  return `${origin}/transfer?${params.toString()}`;
}

/** 管理员只生成一次性确认链接；所有权必须由目标账号本人确认后才会变化。 */
export function AdminTransferDialog({
  project,
  onClose,
}: {
  project: AdminProject;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const users = useQuery({
    queryKey: ["admin", "users"],
    queryFn: adminApi.users,
  });
  const [userId, setUserId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [invitation, setInvitation] = useState<OwnershipTransferInvitation | null>(null);
  const [link, setLink] = useState<string | null>(null);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!userId) {
      setError(t("admin.transfer.selectRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await adminApi.requestTransfer(project.id, userId);
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      setInvitation(result);
      setLink(buildTransferLink(result));
      toast.showToast(t("admin.transfer.linkGenerated"));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("admin.transfer.generateFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(): Promise<void> {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast.showToast(t("admin.transfer.linkCopied"));
    } catch {
      window.prompt(t("admin.transfer.copyLink"), link);
    }
  }

  return (
    <Modal
      title={t("admin.transfer.title")}
      subtitle={t("admin.transfer.subtitle", {
        project: project.name,
        owner: project.ownerEmail,
      })}
      onClose={onClose}
      small
      footer={
        invitation ? (
          <button className="btn btn--primary" type="button" onClick={onClose}>
            {t("common.close")}
          </button>
        ) : (
          <>
            <button className="btn btn--ghost" type="button" onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button
              className="btn btn--primary"
              type="submit"
              form="transfer-form"
              disabled={busy || !userId}
            >
              {busy ? t("admin.transfer.generating") : t("admin.transfer.generate")}
            </button>
          </>
        )
      }
    >
      {invitation && link ? (
        <div className="transfer-created">
          <div className="form-section__title">
            <strong>{t("admin.transfer.createdTitle")}</strong>
            <span className="muted">{t("admin.transfer.validFor")}</span>
          </div>
          <p className="form-hint">
            {t("admin.transfer.sendHint", {
              email: invitation.targetEmail,
              date: formatDateTime(invitation.expiresAt),
            })}
          </p>
          <label className="form-field">
            <span className="form-label">{t("admin.transfer.linkLabel")}</span>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className="form-input"
                readOnly
                value={link}
                aria-label={t("admin.transfer.linkAria")}
                onFocus={(event) => event.target.select()}
              />
              <button className="btn btn--small" type="button" onClick={() => void copyLink()}>
                {t("admin.transfer.copy")}
              </button>
            </div>
          </label>
          <p className="form-hint">{t("admin.transfer.notImmediate")}</p>
        </div>
      ) : (
        <form id="transfer-form" onSubmit={(event) => void submit(event)}>
          {error && <div className="form-error">{error}</div>}
          {users.isError ? (
            <div className="form-error">
              {t("admin.transfer.usersLoadFailed", { message: users.error.message })}
              <button
                className="btn btn--text btn--small"
                type="button"
                onClick={() => void users.refetch()}
              >
                {t("common.retry")}
              </button>
            </div>
          ) : (
            <label className="form-field">
              <span className="form-label">{t("admin.transfer.targetUser")}</span>
              <select
                className="form-select"
                data-autofocus
                value={userId}
                disabled={users.isPending}
                onChange={(event) => setUserId(event.target.value)}
              >
                <option value="">
                  {users.isPending
                    ? t("admin.transfer.loadingUsers")
                    : t("admin.transfer.userPlaceholder")}
                </option>
                {users.data?.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} · {user.email}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="form-hint">{t("admin.transfer.hint")}</p>
        </form>
      )}
    </Modal>
  );
}
