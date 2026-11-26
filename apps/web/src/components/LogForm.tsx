import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "../lib/cache";

const nowLocal = (): string => dayjs().format("YYYY-MM-DDTHH:mm");

export function LogForm({ itemId }: { itemId: number }) {
  const queryClient = useQueryClient();
  const [content, setContent] = useState("");
  const [minutes, setMinutes] = useState("");
  const [when, setWhen] = useState(nowLocal);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (input: { content: string; minutes: number | null; createdAt?: number }) =>
      api.addLog(itemId, input),
    onSuccess: () => {
      setContent("");
      setMinutes("");
      setWhen(nowLocal());
      setError(null);
      invalidateItemViews(queryClient, itemId);
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "记录失败，请重试");
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (content.trim().length === 0) {
      setError("记录内容不能为空");
      return;
    }

    let minutesValue: number | null = null;
    if (minutes.trim().length > 0) {
      const parsed = Number(minutes);
      if (!Number.isInteger(parsed) || parsed < 0) {
        setError("用时必须是不小于 0 的整数");
        return;
      }
      minutesValue = parsed;
    }

    let createdAt: number | undefined;
    if (when.trim().length > 0) {
      const ms = new Date(when).getTime();
      if (!Number.isFinite(ms)) {
        setError("执行时间不合法");
        return;
      }
      if (ms > Date.now()) {
        setError("执行时间不能晚于当前时间");
        return;
      }
      createdAt = ms;
    }

    mutation.mutate({ content: content.trim(), minutes: minutesValue, createdAt });
  }

  return (
    <form className="log-form" onSubmit={handleSubmit}>
      <div className="field">
        <label className="field__label" htmlFor="log-content">
          记录一次执行
        </label>
        <textarea
          id="log-content"
          rows={2}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="做了什么，进展到哪一步"
        />
      </div>

      <div className="log-form__foot">
        <div className="field field--when">
          <label className="field__label" htmlFor="log-when">
            执行时间
          </label>
          <input
            id="log-when"
            type="datetime-local"
            value={when}
            onChange={(event) => setWhen(event.target.value)}
          />
        </div>

        <div className="field field--minutes">
          <label className="field__label" htmlFor="log-minutes">
            用时（分钟）
          </label>
          <input
            id="log-minutes"
            inputMode="numeric"
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
            placeholder="可选"
          />
        </div>

        <button type="submit" className="btn btn--line btn--sm" disabled={mutation.isPending}>
          {mutation.isPending ? "保存中" : "记一笔"}
        </button>
      </div>

      {error && <p className="error">{error}</p>}
    </form>
  );
}
