import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  adminBanUser,
  adminCreateUser,
  adminDeleteUser,
  adminPreviewDelete,
  adminResetPassword,
  type AdminUserRow,
  type UserDeletionPreview,
} from "../api/auth";

/** 账号维护弹窗的统一外壳：遮罩、Esc 关闭、焦点语义与既有 admin-modal 样式一致。 */
function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="admin-modal" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="admin-modal__backdrop" aria-label="关闭" onClick={onClose} />
      <div className="admin-modal__panel">
        <h2 className="admin-modal__title">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** 创建账号：低频操作收进弹窗，不再常驻页面顶部。 */
export function CreateUserDialog({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!name.trim() || !email.trim() || password.length < 8) {
      setError("姓名、邮箱必填，密码至少 8 位");
      return;
    }
    setBusy(true);
    const message = await adminCreateUser({
      name: name.trim(),
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    onDone(`已创建 ${email.trim()}，其个人租户已自动开通`);
  }

  return (
    <Modal title="创建账号" onClose={onClose}>
      <p className="admin-modal__note">创建后自动开通个人空间，账号不支持自助注册。</p>
      <form onSubmit={(e) => void submit(e)}>
        <div className="field">
          <label className="field__label" htmlFor="new-user-name">
            姓名
          </label>
          <input
            id="new-user-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label className="field__label" htmlFor="new-user-email">
            邮箱
          </label>
          <input
            id="new-user-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label className="field__label" htmlFor="new-user-password">
            初始密码（至少 8 位）
          </label>
          <input
            id="new-user-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
        </div>
        {error && <p className="error">{error}</p>}
        <div className="admin-modal__actions">
          <button type="button" className="btn btn--line" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn btn--solid" disabled={busy}>
            {busy ? "创建中…" : "确认创建"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** 禁用账号：原因走应用内弹窗，替代原生 window.prompt。 */
export function BanUserDialog({
  row,
  onClose,
  onDone,
}: {
  row: AdminUserRow;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    const message = await adminBanUser(row.id, reason.trim() || undefined);
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    onDone(`已禁用 ${row.email}，相关会话已失效`);
  }

  return (
    <Modal title="禁用账号" onClose={onClose}>
      <p className="admin-modal__note">
        {row.name} · {row.email}
      </p>
      <p className="admin-modal__note">禁用后该账号立即无法登录，已有会话失效；可随时重新启用。</p>
      <form onSubmit={(e) => void submit(e)}>
        <div className="field">
          <label className="field__label" htmlFor="ban-reason">
            禁用原因（可留空）
          </label>
          <input
            id="ban-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            autoComplete="off"
          />
        </div>
        {error && <p className="error">{error}</p>}
        <div className="admin-modal__actions">
          <button type="button" className="btn btn--line" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn btn--solid" disabled={busy}>
            {busy ? "禁用中…" : "确认禁用"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ResetPasswordDialog({
  row,
  onClose,
  onDone,
}: {
  row: AdminUserRow;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (value.length < 8) {
      setError("密码至少 8 位");
      return;
    }
    setBusy(true);
    const message = await adminResetPassword(row.id, value);
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    onDone(`已重置 ${row.email} 的密码，旧会话已失效`);
  }

  return (
    <Modal title="重置密码" onClose={onClose}>
      <p className="admin-modal__note">{row.email}</p>
      <form onSubmit={(e) => void submit(e)}>
        <div className="field">
          <label className="field__label" htmlFor="reset-password">
            新密码（至少 8 位）
          </label>
          <input
            id="reset-password"
            type="password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="new-password"
          />
        </div>
        {error && <p className="error">{error}</p>}
        <div className="admin-modal__actions">
          <button type="button" className="btn btn--line" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn btn--solid" disabled={busy}>
            {busy ? "提交中…" : "确认重置"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function DeleteUserDialog({
  row,
  onClose,
  onDone,
}: {
  row: AdminUserRow;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const [preview, setPreview] = useState<UserDeletionPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void adminPreviewDelete(row.id).then((result) => {
      if (result.data) setPreview(result.data);
      else setLoadError(result.message ?? "无法读取删除信息");
    });
  }, [row.id]);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!preview) return;
    if (preview.reason) {
      setError(preview.reason);
      return;
    }
    if (confirmEmail.trim().toLowerCase() !== preview.user.email.toLowerCase()) {
      setError("请输入完整邮箱确认");
      return;
    }
    setBusy(true);
    const message = await adminDeleteUser(row.id, preview.requiresForce);
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    onDone(`已删除 ${row.email}${preview.requiresForce ? "，业务数据已清空" : ""}`);
  }

  return (
    <Modal title="删除账号" onClose={onClose}>
      {loadError && <p className="error">{loadError}</p>}
      {!preview && !loadError && <p className="admin-modal__note">正在读取数据量…</p>}
      {preview && (
        <form onSubmit={(e) => void submit(e)}>
          <p className="admin-modal__note">
            {preview.user.name} · {preview.user.email}
          </p>
          {preview.reason ? (
            <p className="error">{preview.reason}</p>
          ) : (
            <>
              <p className="admin-modal__note">
                个人空间 {preview.personalOrganizations.length} 个；事项 {preview.counts.items}、日志{" "}
                {preview.counts.logs}、检查 {preview.counts.reviews}、改进项 {preview.counts.actions}。
              </p>
              {preview.requiresForce && (
                <p className="error">
                  这会永久清空该用户的全部业务数据，无法恢复。请输入完整邮箱确认。
                </p>
              )}
              <div className="field">
                <label className="field__label" htmlFor="delete-confirm-email">
                  确认邮箱
                </label>
                <input
                  id="delete-confirm-email"
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  autoComplete="off"
                />
              </div>
            </>
          )}
          {error && <p className="error">{error}</p>}
          <div className="admin-modal__actions">
            <button type="button" className="btn btn--line" onClick={onClose}>
              取消
            </button>
            {!preview.reason && (
              <button type="submit" className="btn btn--solid" disabled={busy}>
                {busy ? "删除中…" : preview.requiresForce ? "强制删除" : "确认删除"}
              </button>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
