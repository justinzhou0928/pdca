import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { adminListUsers, adminUnbanUser, type AdminUserRow } from "../api/auth";
import { QueryState } from "../components/QueryState";
import { AdminAuditPanel } from "../components/AdminAuditPanel";
import { useDebouncedValue } from "../lib/hooks";
import {
  BanUserDialog,
  CreateUserDialog,
  DeleteUserDialog,
  ResetPasswordDialog,
} from "../components/AdminUserDialogs";

type DialogState =
  | { kind: "create" }
  | { kind: "reset" | "ban" | "delete"; row: AdminUserRow }
  | null;

type Feedback = { kind: "ok" | "error"; text: string } | null;

/**
 * 账号管理：高频的浏览与维护占主体，低频的创建收进页头主按钮 + 弹窗。
 * 行内操作统一为文字级按钮，危险操作仅以警示色区分，不与常规操作争夺视觉权重。
 */
export function AdminUsersPage() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const queryClient = useQueryClient();

  const users = useQuery({
    queryKey: ["admin-users", debouncedSearch],
    queryFn: () => adminListUsers(debouncedSearch.trim() || undefined),
  });

  const rows = users.data?.users ?? [];
  const total = users.data?.total ?? rows.length;
  const bannedCount = rows.filter((row) => row.banned).length;

  async function handleUnban(row: AdminUserRow): Promise<void> {
    const error = await adminUnbanUser(row.id);
    setFeedback(
      error ? { kind: "error", text: error } : { kind: "ok", text: `已启用 ${row.email}` },
    );
    if (!error) {
      void users.refetch();
      void queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
    }
  }

  function done(text: string): void {
    setDialog(null);
    setFeedback({ kind: "ok", text });
    void users.refetch();
    void queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="page-head__eyebrow">工作台 / 账号管理</p>
          <h1 className="page__title">账号管理</h1>
          <p className="page__note">
            自助注册已关闭。新账号创建后自动开通个人空间；删除有数据的空间需要二次确认。
          </p>
        </div>
        <button
          type="button"
          className="btn btn--solid"
          onClick={() => setDialog({ kind: "create" })}
        >
          创建账号
        </button>
      </header>

      <div className="admin-toolbar">
        <div className="field">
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
        <p className="admin-stats">
          共 {total} 个账号{bannedCount > 0 ? ` · 已禁用 ${bannedCount}` : ""}
        </p>
      </div>

      {feedback && (
        <p
          className={`admin-feedback ${feedback.kind === "ok" ? "admin-note" : "error"}`}
          role="status"
        >
          {feedback.text}
        </p>
      )}
      {users.data?.message && <p className="error">{users.data.message}</p>}

      <div className="sections">
        <section className="section">
          <div className="section__head">
            <h2 className="section__title">账号列表</h2>
            <span className="section__count">{total}</span>
          </div>
          <QueryState query={users} loading="正在加载账号。" />
          {!users.isPending && rows.length === 0 && !users.data?.message && (
            <p className="section__empty">没有匹配的账号。</p>
          )}
          {rows.map((row) => (
            <AdminRow
              key={row.id}
              row={row}
              onToggleBan={() =>
                row.banned ? void handleUnban(row) : setDialog({ kind: "ban", row })
              }
              onReset={() => setDialog({ kind: "reset", row })}
              onDelete={() => setDialog({ kind: "delete", row })}
            />
          ))}
        </section>
        <AdminAuditPanel />
      </div>

      {dialog?.kind === "create" && (
        <CreateUserDialog onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.kind === "ban" && (
        <BanUserDialog row={dialog.row} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.kind === "reset" && (
        <ResetPasswordDialog row={dialog.row} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.kind === "delete" && (
        <DeleteUserDialog row={dialog.row} onClose={() => setDialog(null)} onDone={done} />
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
    <div className={row.banned ? "row row--banned admin-row" : "row admin-row"}>
      <div className="row__main">
        <p className="row__title">{row.name}</p>
        <p className="row__meta">
          <span className="admin-email">{row.email}</span>
          {row.role === "admin" && <span className="flag flag--admin">平台管理员</span>}
          {row.banned && <span className="flag">已禁用</span>}
          {row.createdAt && (
            <span className="admin-created">加入于 {dayjs(row.createdAt).format("YYYY.MM.DD")}</span>
          )}
        </p>
      </div>
      <div className="row__actions">
        <details className="row-menu">
          <summary className="btn btn--text">更多</summary>
          <div className="row-menu__list">
            <button
              type="button"
              onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                onReset();
              }}
            >
              重置密码
            </button>
            <button
              type="button"
              onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                onToggleBan();
              }}
            >
              {row.banned ? "启用账号" : "禁用账号"}
            </button>
            <button
              type="button"
              className="row-menu__danger"
              onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                onDelete();
              }}
            >
              删除账号
            </button>
          </div>
        </details>
      </div>
    </div>
  );
}
