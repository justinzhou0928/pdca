import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import type { Log } from "@pdca/shared";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "../lib/cache";
import { formatMinutes, formatTime } from "../lib/format";

interface LogListProps {
  itemId: number;
  logs: Log[];
  editable: boolean;
}

interface Draft {
  content: string;
  minutes: string;
  when: string;
}

const nowLocal = (): string => dayjs().format("YYYY-MM-DDTHH:mm");

/** 执行记录列表：执行中可改内容、用时与执行时间，删除走二次确认。 */
export function LogList({ itemId, logs, editable }: LogListProps) {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft>({ content: "", minutes: "", when: nowLocal() });
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: (input: { id: number; content: string; minutes: number | null; createdAt: number }) =>
      api.updateLog(itemId, input.id, {
        content: input.content,
        minutes: input.minutes,
        createdAt: input.createdAt,
      }),
    onSuccess: () => {
      setEditingId(null);
      setError(null);
      invalidateItemViews(queryClient, itemId);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "保存失败，请重试"),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.deleteLog(itemId, id),
    onSuccess: () => {
      setConfirmingId(null);
      setError(null);
      invalidateItemViews(queryClient, itemId);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "删除失败，请重试"),
  });

  function beginEdit(log: Log): void {
    setEditingId(log.id);
    setConfirmingId(null);
    setError(null);
    setDraft({
      content: log.content,
      minutes: log.minutes === null ? "" : String(log.minutes),
      when: dayjs(log.createdAt).format("YYYY-MM-DDTHH:mm"),
    });
  }

  function save(event: FormEvent<HTMLFormElement>, log: Log): void {
    event.preventDefault();
    const content = draft.content.trim();
    if (content.length === 0) {
      setError("执行记录不能为空");
      return;
    }

    let minutes: number | null = null;
    if (draft.minutes.trim().length > 0) {
      const parsed = Number(draft.minutes);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1440) {
        setError("用时必须是 0–1440 之间的整数");
        return;
      }
      minutes = parsed;
    }

    const createdAt = new Date(draft.when).getTime();
    if (!Number.isFinite(createdAt)) {
      setError("执行时间不合法");
      return;
    }
    if (createdAt > Date.now()) {
      setError("执行时间不能晚于当前时间");
      return;
    }

    update.mutate({ id: log.id, content, minutes, createdAt });
  }

  return (
    <div className="log-list">
      {logs.map((log) =>
        editingId === log.id ? (
          <form
            key={log.id}
            className="log-entry log-entry--editing"
            onSubmit={(event) => save(event, log)}
          >
            <div className="field">
              <label className="field__label" htmlFor={`log-edit-content-${log.id}`}>
                执行记录
              </label>
              <textarea
                id={`log-edit-content-${log.id}`}
                rows={2}
                value={draft.content}
                onChange={(event) => setDraft({ ...draft, content: event.target.value })}
                autoFocus
              />
            </div>
            <div className="log-form__foot">
              <div className="field field--when">
                <label className="field__label" htmlFor={`log-edit-when-${log.id}`}>
                  执行时间
                </label>
                <input
                  id={`log-edit-when-${log.id}`}
                  type="datetime-local"
                  value={draft.when}
                  onChange={(event) => setDraft({ ...draft, when: event.target.value })}
                />
              </div>
              <div className="field field--minutes">
                <label className="field__label" htmlFor={`log-edit-minutes-${log.id}`}>
                  用时（分钟）
                </label>
                <input
                  id={`log-edit-minutes-${log.id}`}
                  inputMode="numeric"
                  value={draft.minutes}
                  onChange={(event) => setDraft({ ...draft, minutes: event.target.value })}
                  placeholder="可选"
                />
              </div>
              <div className="log-entry__actions">
                <button
                  type="button"
                  className="btn btn--text"
                  onClick={() => {
                    setEditingId(null);
                    setError(null);
                  }}
                >
                  取消
                </button>
                <button type="submit" className="btn btn--solid btn--sm" disabled={update.isPending}>
                  {update.isPending ? "保存中" : "保存"}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <article key={log.id} className="log-entry">
            <time className="log-entry__time">{formatTime(log.createdAt)}</time>
            <div className="log-entry__body">
              <p>{log.content}</p>
            </div>
            <span className="log-entry__minutes">
              {log.minutes !== null ? formatMinutes(log.minutes) : ""}
            </span>
            {editable && (
              <div className="log-entry__actions">
                {confirmingId === log.id ? (
                  <>
                    <button
                      type="button"
                      className="btn btn--text btn--danger"
                      onClick={() => remove.mutate(log.id)}
                      disabled={remove.isPending}
                    >
                      {remove.isPending ? "删除中" : "确认删除"}
                    </button>
                    <button
                      type="button"
                      className="btn btn--text"
                      onClick={() => setConfirmingId(null)}
                    >
                      取消
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="btn btn--text" onClick={() => beginEdit(log)}>
                      编辑
                    </button>
                    <button
                      type="button"
                      className="btn btn--text"
                      onClick={() => setConfirmingId(log.id)}
                    >
                      删除
                    </button>
                  </>
                )}
              </div>
            )}
          </article>
        ),
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}