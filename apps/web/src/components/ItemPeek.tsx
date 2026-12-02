import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { Item } from "@pdca/shared";
import { api } from "../api/client";
import { formatDue, formatTime } from "../lib/format";
import { PRIORITY_TEXT, STATUS_TEXT } from "../lib/labels";
import { useItemActions } from "../lib/item-actions";
import { CycleSteps } from "./CycleSteps";
import { LogForm } from "./LogForm";
import { LogList } from "./LogList";

/**
 * 行内“子菜单”：点任务行后从右侧滑出，先看任务信息和 PDCA 进度，
 * 再按当前阶段给出唯一的主操作（开始 / 去检查 / 恢复），归档等动作放在次级位。
 */
export function ItemPeek({ itemId, onClose }: { itemId: number; onClose: () => void }) {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const detail = useQuery({
    queryKey: ["item", itemId],
    queryFn: () => api.item(itemId),
  });

  const item: Item | undefined = detail.data;
  const { start, archive, restore } = useItemActions({
    itemId,
    onError: setError,
  });

  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const archived = item ? item.archivedAt !== null : false;
  const status = item?.status ?? "plan";
  const canLog = !archived && status === "doing";
  const current = archived ? -1 : status === "plan" ? 0 : status === "doing" ? 1 : 3;
  const due = item ? formatDue(item.dueAt) : null;

  function openDetail(): void {
    onClose();
    navigate(`/items/${itemId}`);
  }

  return (
    <div className="peek-layer">
      <button type="button" className="peek__backdrop" aria-label="关闭" onClick={onClose} />
      <aside className="peek" role="dialog" aria-modal="true" aria-label="任务信息">
        <header className="peek__head">
          <div className="peek__eyebrow">
            <span>任务 #{itemId}</span>
            <button type="button" className="peek__close" onClick={onClose} aria-label="关闭">
              ×
            </button>
          </div>
          <h2 className="peek__title">{item?.title ?? "正在载入…"}</h2>
          {item && (
            <div className="peek__meta">
              <span className={`row__status row__status--${status}`}>{STATUS_TEXT[status]}</span>
              {archived && <span className="row__status">已归档</span>}
              <span className="chip">优先级 {PRIORITY_TEXT[item.priority]}</span>
              {due && <span className={due.overdue ? "chip chip--alert" : "chip"}>{due.text}</span>}
              {item.tags.map((tag) => (
                <span key={tag} className="chip">#{tag}</span>
              ))}
            </div>
          )}
        </header>

        <div className="peek__body">
          <CycleSteps current={current} />

          <section className="peek__block">
            <h3>预期结果</h3>
            {item?.goal ? (
              <p className="peek__goal">{item.goal}</p>
            ) : (
              <p className="peek__muted">未填写。可在完整详情里补充完成标准。</p>
            )}
          </section>

          <section className="peek__block peek__logs">
            <h3>执行记录 · {detail.data?.logs.length ?? 0}</h3>
            {canLog ? (
              <LogForm itemId={itemId} />
            ) : (
              <p className="peek__muted">
                {archived
                  ? "已归档，记录只读。"
                  : status === "plan"
                    ? "开始执行后可以记录过程。"
                    : "已完成，记录只读。"}
              </p>
            )}
            {detail.data && detail.data.logs.length > 0 ? (
              <LogList itemId={itemId} logs={detail.data.logs} editable={false} />
            ) : (
              canLog && <p className="peek__muted">还没有执行记录。</p>
            )}
          </section>

          <section className="peek__stats">
            <div>
              <strong>{detail.data?.reviews.length ?? 0}</strong>
              <span>检查</span>
            </div>
            <div>
              <strong>{detail.data?.actions.length ?? 0}</strong>
              <span>改进项</span>
            </div>
          </section>

          {error && <p className="error">{error}</p>}

          {item && (
            <section className="peek__block">
              <h3>时间</h3>
              <p className="peek__muted">
                创建于 {formatTime(item.createdAt)} · 最近更新 {formatTime(item.updatedAt)}
              </p>
            </section>
          )}
        </div>

        <footer className="peek__foot">
          {item && status === "plan" && !archived && (
            <button
              type="button"
              className="btn btn--solid btn--sm"
              onClick={() => start.mutate()}
              disabled={start.isPending}
            >
              {start.isPending ? "启动中…" : "开始执行"}
            </button>
          )}
          {item && status === "doing" && !archived && (
            <Link className="btn btn--solid btn--sm" to={`/items/${itemId}#check`} onClick={onClose}>
              去检查
            </Link>
          )}
          {item && status === "done" && !archived && (
            <span className="peek__sealed">已完成 · 已封存</span>
          )}
          {archived && (
            <button
              type="button"
              className="btn btn--line btn--sm"
              onClick={() =>
                restore.mutate(undefined, {
                  onSuccess: onClose,
                })
              }
              disabled={restore.isPending}
            >
              {restore.isPending ? "恢复中…" : "恢复"}
            </button>
          )}

          <span className="peek__foot-gap" />

          {item && !archived && status !== "done" && (
            <button
              type="button"
              className="btn btn--text peek__archive"
              onClick={() =>
                archive.mutate(undefined, {
                  onSuccess: onClose,
                })
              }
              disabled={archive.isPending}
            >
              {archive.isPending ? "归档中…" : "归档"}
            </button>
          )}
          <button type="button" className="btn btn--text" onClick={openDetail}>
            完整详情 →
          </button>
        </footer>
      </aside>
    </div>
  );
}
