import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  adminBanUser,
  adminCreateUser,
  adminDeleteUser,
  adminListUsers,
  adminPreviewDelete,
  adminResetPassword,
  adminUnbanUser,
  type AdminUserRow,
  type UserDeletionPreview,
} from "../api/auth";

type DialogState =
  | { kind: "reset"; row: AdminUserRow }
  | { kind: "delete"; row: AdminUserRow }
  | null;

export function AdminUsersPage() {
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dialog, setDialog] = useState<DialogState>(null);
  const [status, setStatus] = useState<{ kind: "idle" | "ok" | "error"; text: string }>({
    kind: "idle",
    text: "",
  });

  const users = useQuery({
    queryKey: ["admin-users", search],
    queryFn: () => adminListUsers(search.trim() || undefined),
  });

  async function handleCreate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!name.trim() || !email.trim() || password.length < 8) {
      setStatus({ kind: "error", text: "姓名、邮箱必填，密码至少 8 位" });
      return;
    }
    const error = await adminCreateUser({ name: name.trim(), email: email.trim(), password });
    if (error) {
      setStatus({ kind: "error", text: error });
      return;
    }
    setStatus({ kind: "ok", text: `已创建 ${email.trim()}，其个人租户已自动开通` });
    setName("");
    setEmail("");
    setPassword("");
    void users.refetch();
  }

  async function toggleBan(row: AdminUserRow): Promise<void> {
    let reason: string | undefined;
    if (!row.banned) {
      const input = window.prompt("禁用原因（可留空）");
      if (input === null) return;
      reason = input.trim() || undefined;
    }
    const error = row.banned
      ? await adminUnbanUser(row.id)
      : await adminBanUser(row.id, reason);
    setStatus(error ? { kind: "error", text: error } : { kind: "ok", text: row.banned ? "已启用" : "已禁用，相关会话已失效" });
    if (!error) void users.refetch();
  }

  return (
    <div className="page">
      <h1 className="page__title">账号管理</h1>
      <p className="page__note">
        自助注册已关闭，新账号在这里创建；创建后自动开通个人空间。删除有数据的空间需要二次确认。
      </p>

      <form className="composer" onSubmit={(e) => void handleCreate(e)}>
        <div className="composer__extra">
          <div className="field">
            <label className="field__label" htmlFor="new-user-name">
              姓名
            </label>
            <input id="new-user-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="new-user-email">
              邮箱
            </label>
            <input id="new-user-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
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
          <div className="field">
            <label className="field__label" htmlFor="new-user-submit">
              &nbsp;
            </label>
            <button id="new-user-submit" type="submit" className="btn btn--solid" aria-label="创建账号">
              创建账号
            </button>
          </div>
        </div>
        {status.kind !== "idle" && (
          <p className={status.kind === "ok" ? "admin-note" : "error"}>{status.text}</p>
        )}
      </form>

      <div className="field" style={{ margin: "16px 0" }}>
        <label className="sr-only" htmlFor="user-search">
          搜索账号
        </label>
        <input
          id="user-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="按姓名或邮箱搜索"
          autoComplete="off"
        />
      </div>

      {users.data?.message && <p className="error">{users.data.message}</p>}

      <div className="sections">
        <section className="section">
          <div className="section__head">
            <h2 className="section__title">账号列表</h2>
            <span className="section__count">{users.data?.total ?? users.data?.users.length ?? 0}</span>
          </div>
          {!users.isPending && (users.data?.users.length ?? 0) === 0 && !users.data?.message && (
            <p className="section__empty">没有匹配的账号。</p>
          )}
          {users.data?.users.map((row) => (
            <AdminRow
              key={row.id}
              row={row}
              onToggleBan={() => void toggleBan(row)}
              onReset={() => setDialog({ kind: "reset", row })}
              onDelete={() => setDialog({ kind: "delete", row })}
            />
          ))}
        </section>
      </div>

      {dialog?.kind === "reset" && (
        <ResetPasswordDialog
          row={dialog.row}
          onClose={() => setDialog(null)}
          onDone={(text) => {
            setDialog(null);
            setStatus({ kind: "ok", text });
            void users.refetch();
          }}
        />
      )}
      {dialog?.kind === "delete" && (
        <DeleteUserDialog
          row={dialog.row}
          onClose={() => setDialog(null)}
          onDone={(text) => {
            setDialog(null);
            setStatus({ kind: "ok", text });
            void users.refetch();
          }}
        />
      )}
    </div>
  );
}

function AdminRow({
  row,
  onToggleBan,
  onReset,
  onDelete,
}: {
  row: AdminUserRow;
  onToggleBan: () => void;
  onReset: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="row">
      <div className="row__main">
        <p className="row__title">{row.name}</p>
        <p className="row__meta">
          <span>{row.email}</span>
          {row.role === "admin" && <span className="flag">平台管理员</span>}
          {row.banned && <span className="flag">已禁用</span>}
        </p>
      </div>
      <div className="row__actions">
        <button type="button" className="btn btn--line btn--sm" onClick={onToggleBan}>
          {row.banned ? "启用" : "禁用"}
        </button>
        <button type="button" className="btn btn--line btn--sm" onClick={onReset}>
          重置密码
        </button>
        <button type="button" className="btn btn--text btn--danger btn--sm" onClick={onDelete}>
          删除
        </button>
      </div>
    </div>
  );
}

function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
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

function ResetPasswordDialog({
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

function DeleteUserDialog({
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
