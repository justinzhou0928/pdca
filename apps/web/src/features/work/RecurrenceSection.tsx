import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import type { RecurrenceFrequency, RecurrenceInput, WeekdayCode } from "@pdca/shared";
import { endOfDayFromDateInput, formatWeekdayNarrow } from "../../lib/format";
import i18n from "../../i18n";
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

const WEEKDAY_ORDER: Array<{ code: WeekdayCode; offset: number }> = [
  { code: "MO", offset: 0 },
  { code: "TU", offset: 1 },
  { code: "WE", offset: 2 },
  { code: "TH", offset: 3 },
  { code: "FR", offset: 4 },
  { code: "SA", offset: 5 },
  { code: "SU", offset: 6 },
];

const FREQ_OPTIONS: Array<{ value: RecurrenceFrequencyDraft; label: string }> = [
  { value: "NONE", label: "work.recurrence.freq.none" },
  { value: "DAILY", label: "work.recurrence.freq.daily" },
  { value: "WEEKLY", label: "work.recurrence.freq.weekly" },
  { value: "MONTHLY", label: "work.recurrence.freq.monthly" },
  { value: "YEARLY", label: "work.recurrence.freq.yearly" },
];

const END_OPTIONS: Array<{ value: RecurrenceDraft["endMode"]; label: string }> = [
  { value: "never", label: "work.recurrence.end.never" },
  { value: "until", label: "work.recurrence.end.until" },
  { value: "count", label: "work.recurrence.end.count" },
];

const UNIT_KEY: Record<Exclude<RecurrenceFrequencyDraft, "NONE">, string> = {
  DAILY: "work.recurrence.unit.day",
  WEEKLY: "work.recurrence.unit.week",
  MONTHLY: "work.recurrence.unit.month",
  YEARLY: "work.recurrence.unit.year",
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
  if (!dueDate) return { input: null, error: i18n.t("work.recurrence.error.needDue") };
  const interval = Number(draft.interval);
  if (!Number.isInteger(interval) || interval < 1 || interval > 99) {
    return { input: null, error: i18n.t("work.recurrence.error.interval") };
  }
  const input: RecurrenceInput = { freq: draft.freq, interval };
  if (draft.freq === "WEEKLY") {
    if (draft.weekdays.length === 0)
      return { input: null, error: i18n.t("work.recurrence.error.weekdays") };
    input.weekdays = WEEKDAY_ORDER.filter((day) => draft.weekdays.includes(day.code)).map(
      (day) => day.code,
    );
  }
  if (draft.freq === "MONTHLY") {
    const monthDay = Number(draft.monthDay);
    if (!Number.isInteger(monthDay) || monthDay === 0 || monthDay < -31 || monthDay > 31) {
      return { input: null, error: i18n.t("work.recurrence.error.monthDay") };
    }
    input.monthDay = monthDay;
  }
  if (draft.endMode === "count") {
    const count = Number(draft.count);
    if (!Number.isInteger(count) || count < 1 || count > 500) {
      return { input: null, error: i18n.t("work.recurrence.error.count") };
    }
    input.count = count;
  }
  if (draft.endMode === "until") {
    if (!draft.untilDate)
      return { input: null, error: i18n.t("work.recurrence.error.untilRequired") };
    if (dayjs(draft.untilDate).isBefore(dayjs(dueDate), "day")) {
      return { input: null, error: i18n.t("work.recurrence.error.untilBeforeDue") };
    }
    const until = endOfDayFromDateInput(draft.untilDate);
    if (until == null)
      return { input: null, error: i18n.t("work.recurrence.error.untilBeforeDue") };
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
  const { t } = useTranslation();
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
        <strong>{t("work.recurrence.title")}</strong>
        <span className="muted">{t("work.recurrence.hint")}</span>
      </div>
      <fieldset
        className="cal-seg cal-seg--small"
        aria-label={t("work.recurrence.freqLabel")}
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
            {t(option.label)}
          </button>
        ))}
      </fieldset>

      {draft.freq !== "NONE" && (
        <>
          <div className="repeat-inline" style={{ marginTop: 9 }}>
            <span>{t("work.recurrence.every")}</span>
            <input
              className="form-input input-tiny"
              type="number"
              min={1}
              max={99}
              aria-label={t("work.recurrence.intervalAria")}
              value={draft.interval}
              onChange={(event) => onChange({ ...draft, interval: event.target.value })}
            />
            <span>{t(UNIT_KEY[draft.freq])}</span>
            {draft.freq === "MONTHLY" && (
              <select
                className="form-select"
                aria-label={t("work.recurrence.monthDay")}
                value={draft.monthDay}
                onChange={(event) => onChange({ ...draft, monthDay: event.target.value })}
              >
                {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                  <option key={day} value={String(day)}>
                    {t("work.recurrence.monthDaySpecific", { day })}
                  </option>
                ))}
                <option value="-1">{t("work.recurrence.monthDayLast")}</option>
              </select>
            )}
            {draft.freq === "YEARLY" && <span>{t("work.recurrence.yearlyNote")}</span>}
          </div>

          {draft.freq === "WEEKLY" && (
            <fieldset className="weekday-picker" aria-label={t("work.recurrence.weekdaysAria")}>
              {WEEKDAY_ORDER.map((day) => (
                <button
                  key={day.code}
                  type="button"
                  aria-pressed={draft.weekdays.includes(day.code)}
                  className={draft.weekdays.includes(day.code) ? "is-active" : ""}
                  onClick={() => toggleWeekday(day.code)}
                >
                  {formatWeekdayNarrow(new Date(2024, 0, 1 + day.offset))}
                </button>
              ))}
            </fieldset>
          )}

          <div className="repeat-inline">
            <span>{t("work.recurrence.end")}</span>
            <fieldset className="cal-seg cal-seg--small" aria-label={t("work.recurrence.endLabel")}>
              {END_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={draft.endMode === option.value}
                  className={draft.endMode === option.value ? "is-active" : ""}
                  onClick={() => onChange({ ...draft, endMode: option.value })}
                >
                  {t(option.label)}
                </button>
              ))}
            </fieldset>
            {draft.endMode === "until" && (
              <input
                className="form-input"
                type="date"
                aria-label={t("work.recurrence.untilAria")}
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
                  aria-label={t("work.recurrence.countAria")}
                  value={draft.count}
                  onChange={(event) => onChange({ ...draft, count: event.target.value })}
                />
                <span>{t("work.recurrence.countUnit")}</span>
              </>
            )}
          </div>

          <div className="cal-note">
            <Icon name="repeat" />
            {t("work.recurrence.note")}
          </div>
        </>
      )}
    </div>
  );
}
