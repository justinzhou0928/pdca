import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { adminListAudit } from "../api/auth";
import { QueryState } from "./QueryState";

const ACTION_LABELS: Record<string, string> = {
  "user.create": "创建账号",
  "user.ban": "禁用账号",
  "user.unban": "启用账号",
  "user.reset_password": "重置密码",
  "user.revoke_sessions": "撤销会话",
  "user.delete": "删除账号",
};

export function AdminAuditPanel() {
  const audit = useQuery({
    queryKey: ["admin-audit"],
    queryFn: () => adminListAudit(30),
  });
  const events = audit.data?.events ?? [];

  return (
    <section className="section">
      <div className="section__head">
        <h2 className="section__title">操作日志</h2>
        <span className="section__count">{events.length}</span>
      </div>
      <p className="page__note page__note--tight">
        记录平台管理员对账号的成功操作，不包含密码等敏感内容。
      </p>
      <QueryState query={audit} loading="正在加载操作日志。" />
      {audit.data?.message && <p className="error">{audit.data.message}</p>}
      {!audit.isPending && events.length === 0 && !audit.data?.message && (
        <p className="section__empty">暂无管理员操作记录。</p>
      )}
      {events.map((event) => {
        const reason = typeof event.detail.reason === "string" ? event.detail.reason : null;
        return (
          <div className="audit-row" key={event.id}>
            <div className="audit-row__main">
              <p className="audit-row__title">
                <span className="audit-action">{ACTION_LABELS[event.action] ?? event.action}</span>
                <span className="audit-target">
                  {event.targetEmail ?? event.targetUserId ?? "—"}
                </span>
              </p>
              <p className="audit-row__meta">
                {event.actorEmail}
                {reason ? ` · ${reason}` : ""}
              </p>
            </div>
            <time className="audit-time" dateTime={new Date(event.createdAt).toISOString()}>
              {dayjs(event.createdAt).format("MM.DD HH:mm")}
            </time>
          </div>
        );
      })}
    </section>
  );
}