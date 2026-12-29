import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
      setError("请选择目标用户");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await adminApi.requestTransfer(project.id, userId);
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      setInvitation(result);
      setLink(buildTransferLink(result));
      toast.showToast("确认链接已生成");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "生成确认链接失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(): Promise<void> {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast.showToast("确认链接已复制");
    } catch {
      window.prompt("复制确认链接", link);
    }
  }

  return (
    <Modal
      title="转移项目所有权"
      subtitle={`${project.name} · 当前所有者 ${project.ownerEmail}`}
      onClose={onClose}
      small
      footer={
        invitation ? (
          <button className="btn btn--primary" type="button" onClick={onClose}>
            关闭
          </button>
        ) : (
          <>
            <button className="btn btn--ghost" type="button" onClick={onClose}>
              取消
            </button>
            <button
              className="btn btn--primary"
              type="submit"
              form="transfer-form"
              disabled={busy || !userId}
            >
              {busy ? "生成中…" : "生成确认链接"}
            </button>
          </>
        )
      }
    >
      {invitation && link ? (
        <div className="transfer-created">
          <div className="form-section__title">
            <strong>一次性确认链接已生成</strong>
            <span className="muted">24 小时内有效</span>
          </div>
          <p className="form-hint">
            请将链接发送给目标账号 <strong>{invitation.targetEmail}</strong>。
            对方需要登录该账号并在 {formatDateTime(invitation.expiresAt)} 前确认。
          </p>
          <label className="form-field">
            <span className="form-label">确认链接</span>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className="form-input"
                readOnly
                value={link}
                aria-label="一次性确认链接"
                onFocus={(event) => event.target.select()}
              />
              <button className="btn btn--small" type="button" onClick={() => void copyLink()}>
                复制
              </button>
            </div>
          </label>
          <p className="form-hint">
            所有权不会立即变更。目标账号确认后，对方成为项目所有者，原所有者保留为可编辑成员。
          </p>
        </div>
      ) : (
        <form id="transfer-form" onSubmit={(event) => void submit(event)}>
          {error && <div className="form-error">{error}</div>}
          {users.isError ? (
            <div className="form-error">
              用户列表加载失败：{users.error.message}
              <button
                className="btn btn--text btn--small"
                type="button"
                onClick={() => void users.refetch()}
              >
                重试
              </button>
            </div>
          ) : (
            <label className="form-field">
              <span className="form-label">目标用户</span>
              <select
                className="form-select"
                data-autofocus
                value={userId}
                disabled={users.isPending}
                onChange={(event) => setUserId(event.target.value)}
              >
                <option value="">
                  {users.isPending ? "正在载入用户…" : "请选择已登录过的用户"}
                </option>
                {users.data?.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} · {user.email}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="form-hint">
            目标账号必须已经至少登录过一次。生成链接不会立即转让所有权，对方需登录目标账号并在 24
            小时内确认；原所有者会保留为可编辑成员。
          </p>
        </form>
      )}
    </Modal>
  );
}
