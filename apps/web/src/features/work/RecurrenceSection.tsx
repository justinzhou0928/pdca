import dayjs from "dayjs";
import type { RecurrenceFrequency, RecurrenceInput, WeekdayCode } from "@pdca/shared";
import { endOfDayFromDateInput } from "../../lib/format";
import { Icon } from "../../lib/ui";

export type RecurrenceFrequencyDraft = "NONE" | RecurrenceFrequency;

export interface RecurrenceDraft {
  freq: RecurrenceFrequencyDraft;
  interval: string;
  weekdays: WeekdayCode[];
  monthDay: string;
  endMode: "never" | "until" | "count";
  untilDate: string;
  count: string;
}

export function initialRecurrenceDraft(): RecurrenceDraft {
  return {
    freq: "NONE",
    interval: "1",
    weekdays: [],
    monthDay: "1",
    endMode: "never",
    untilDate: "",
    count: "10",
  };
}

const DAY_CODES: WeekdayCode[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

const WEEKDAY_ORDER: Array<{ code: WeekdayCode; label: string }> = [
  { code: "MO", label: "一" },
  { code: "TU", label: "二" },
  { code: "WE", label: "三" },
  { code: "TH", label: "四" },
  { code: "FR", label: "五" },
  { code: "SA", label: "六" },
  { code: "SU", label: "日" },
];

const FREQ_OPTIONS: Array<{ value: RecurrenceFrequencyDraft; label: string }> = [
  { value: "NONE", label: "不重复" },
  { value: "DAILY", label: "每天" },
  { value: "WEEKLY", label: "每周" },
  { value: "MONTHLY", label: "每月" },
  { value: "YEARLY", label: "每年" },
];

const END_OPTIONS: Array<{ value: RecurrenceDraft["endMode"]; label: string }> = [
  { value: "never", label: "不结束" },
  { value: "until", label: "指定日期" },
  { value: "count", label: "按次数" },
];

const UNIT_LABEL: Record<Exclude<RecurrenceFrequencyDraft, "NONE">, string> = {
  DAILY: "天",
  WEEKLY: "周",
  MONTHLY: "个月",
  YEARLY: "年",
};

function weekdayOf(date: string): WeekdayCode {
  return DAY_CODES[dayjs(date || undefined).day()] ?? "MO";
}

/** Convert the dialog's draft into the API's structured RRULE input. */
export function recurrenceInputFromDraft(
  draft: RecurrenceDraft,
  dueDate: string,
): { input: RecurrenceInput | null; error: string | null } {
  if (draft.freq === "NONE") return { input: null, error: null };
  if (!dueDate) return { input: null, error: "重复任务需要先设置截止日期" };
  const interval = Number(draft.interval);
  if (!Number.isInteger(interval) || interval < 1 || interval > 99) {
    return { input: null, error: "重复间隔必须是 1 到 99 之间的整数" };
  }
  const input: RecurrenceInput = { freq: draft.freq, interval };
  if (draft.freq === "WEEKLY") {
    if (draft.weekdays.length === 0) return { input: null, error: "每周重复至少选择一天" };
    input.weekdays = WEEKDAY_ORDER.filter((day) => draft.weekdays.includes(day.code)).map(
      (day) => day.code,
    );
  }
  if (draft.freq === "MONTHLY") {
    const monthDay = Number(draft.monthDay);
    if (!Number.isInteger(monthDay) || monthDay === 0 || monthDay < -31 || monthDay > 31) {
      return { input: null, error: "每月重复日期不合法" };
    }
    input.monthDay = monthDay;
  }
  if (draft.endMode === "count") {
    const count = Number(draft.count);
    if (!Number.isInteger(count) || count < 1 || count > 500) {
      return { input: null, error: "重复次数必须是 1 到 500 之间的整数" };
    }
    input.count = count;
  }
  if (draft.endMode === "until") {
    if (!draft.untilDate) return { input: null, error: "请选择重复结束日期" };
    if (dayjs(draft.untilDate).isBefore(dayjs(dueDate), "day")) {
      return { input: null, error: "结束日期不能早于截止日期" };
    }
    const until = endOfDayFromDateInput(draft.untilDate);
    if (until == null) return { input: null, error: "结束日期不合法" };
    input.until = until;
  }
  return { input, error: null };
}

export function RecurrenceSection({
  draft,
  dueDate,
  onChange,
}: {
  draft: RecurrenceDraft;
  dueDate: string;
  onChange: (next: RecurrenceDraft) => void;
}) {
  function changeFrequency(freq: RecurrenceFrequencyDraft): void {
    const next: RecurrenceDraft = { ...draft, freq };
    if (freq === "WEEKLY" && draft.weekdays.length === 0) {
      next.weekdays = [weekdayOf(dueDate || dayjs().format("YYYY-MM-DD"))];
    }
    if (freq === "MONTHLY") {
      next.monthDay = String(dayjs(dueDate || undefined).date() || 1);
    }
    onChange(next);
  }

  function toggleWeekday(code: WeekdayCode): void {
    onChange({
      ...draft,
      weekdays: draft.weekdays.includes(code)
        ? draft.weekdays.filter((day) => day !== code)
        : [...draft.weekdays, code],
    });
  }

  return (
    <div className="form-section">
      <div className="form-section__title">
        <strong>重复</strong>
        <span className="muted">可选 · 按规则自动生成任务</span>
      </div>
      <fieldset
        className="cal-seg cal-seg--small"
        aria-label="重复频率"
        style={{ flexWrap: "wrap" }}
      >
        {FREQ_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={draft.freq === option.value}
            className={draft.freq === option.value ? "is-active" : ""}
            onClick={() => changeFrequency(option.value)}
          >
            {option.label}
          </button>
        ))}
      </fieldset>

      {draft.freq !== "NONE" && (
        <>
          <div className="repeat-inline" style={{ marginTop: 9 }}>
            <span>每</span>
            <input
              className="form-input input-tiny"
              type="number"
              min={1}
              max={99}
              aria-label="重复间隔"
              value={draft.interval}
              onChange={(event) => onChange({ ...draft, interval: event.target.value })}
            />
            <span>{UNIT_LABEL[draft.freq]}</span>
            {draft.freq === "MONTHLY" && (
              <select
                className="form-select"
                aria-label="每月重复日期"
                value={draft.monthDay}
                onChange={(event) => onChange({ ...draft, monthDay: event.target.value })}
              >
                {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                  <option key={day} value={String(day)}>
                    每月第 {day} 日
                  </option>
                ))}
                <option value="-1">每月最后一天</option>
              </select>
            )}
            {draft.freq === "YEARLY" && <span>（按截止日期的月日）</span>}
          </div>

          {draft.freq === "WEEKLY" && (
            <fieldset className="weekday-picker" aria-label="每周重复日">
              {WEEKDAY_ORDER.map((day) => (
                <button
                  key={day.code}
                  type="button"
                  aria-pressed={draft.weekdays.includes(day.code)}
                  className={draft.weekdays.includes(day.code) ? "is-active" : ""}
                  onClick={() => toggleWeekday(day.code)}
                >
                  {day.label}
                </button>
              ))}
            </fieldset>
          )}

          <div className="repeat-inline">
            <span>结束</span>
            <fieldset className="cal-seg cal-seg--small" aria-label="重复结束条件">
              {END_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={draft.endMode === option.value}
                  className={draft.endMode === option.value ? "is-active" : ""}
                  onClick={() => onChange({ ...draft, endMode: option.value })}
                >
                  {option.label}
                </button>
              ))}
            </fieldset>
            {draft.endMode === "until" && (
              <input
                className="form-input"
                type="date"
                aria-label="重复结束日期"
                value={draft.untilDate}
                onChange={(event) => onChange({ ...draft, untilDate: event.target.value })}
              />
            )}
            {draft.endMode === "count" && (
              <>
                <input
                  className="form-input input-tiny"
                  type="number"
                  min={1}
                  max={500}
                  aria-label="重复次数"
                  value={draft.count}
                  onChange={(event) => onChange({ ...draft, count: event.target.value })}
                />
                <span>次</span>
              </>
            )}
          </div>

          <div className="cal-note">
            <Icon name="repeat" />
            第一次按截止日期生成；之后自动生成未来约 3
            个月的实例，每个实例都可以独立完成、取消或改期。
          </div>
        </>
      )}
    </div>
  );
}
