import { useTranslation } from "react-i18next";

/** Due date/time controls shared by create, single-occurrence, and future-series editing. */
export function TaskScheduleFields({
  dueDate,
  dueTime,
  allDay,
  disabled = false,
  onDueDateChange,
  onDueTimeChange,
  onAllDayChange,
}: {
  dueDate: string;
  dueTime: string;
  allDay: boolean;
  disabled?: boolean;
  onDueDateChange: (value: string) => void;
  onDueTimeChange: (value: string) => void;
  onAllDayChange: (value: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="form-row">
      <label className="form-field">
        <span className="form-label">
          {t("work.dialog.fields.dueDate")} <small>{t("common.optional")}</small>
        </span>
        <input
          className="form-input"
          type="date"
          value={dueDate}
          disabled={disabled}
          onChange={(event) => onDueDateChange(event.target.value)}
        />
      </label>
      <div className="form-field">
        <span className="form-label">{t("work.dialog.fields.dueTime")}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <fieldset className="cal-seg cal-seg--small" aria-label={t("work.dialog.fields.dueTime")}>
            <button
              type="button"
              aria-pressed={allDay}
              className={allDay ? "is-active" : ""}
              disabled={disabled}
              onClick={() => onAllDayChange(true)}
            >
              {t("work.dialog.fields.allDay")}
            </button>
            <button
              type="button"
              aria-pressed={!allDay}
              className={!allDay ? "is-active" : ""}
              disabled={disabled}
              onClick={() => onAllDayChange(false)}
            >
              {t("work.dialog.fields.specificTime")}
            </button>
          </fieldset>
          {!allDay && (
            <input
              className="form-input"
              style={{ width: 104 }}
              type="time"
              aria-label={t("work.dialog.fields.dueTimeAria")}
              value={dueTime}
              disabled={disabled}
              onChange={(event) => onDueTimeChange(event.target.value)}
            />
          )}
        </div>
        <p className="form-hint">
          {disabled
            ? t("work.dialog.scheduleLocked")
            : dueDate
              ? allDay
                ? t("work.dialog.fields.hintAllDay")
                : t("work.dialog.fields.hintSpecific")
              : t("work.dialog.fields.hintNoDate")}
        </p>
      </div>
    </div>
  );
}
