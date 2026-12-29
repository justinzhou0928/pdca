import { useTranslation } from "react-i18next";
import { reminderOffsetLabel } from "../../lib/format";
import { Icon } from "../../lib/ui";

const REMINDER_PRESETS = [0, 15, 60, 1440, 4320];

/** Multi-select reminder lead times. Phase 1 shows reminders in-app only. */
export function ReminderSection({
  offsets,
  disabled,
  onChange,
}: {
  offsets: number[];
  disabled: boolean;
  onChange: (next: number[]) => void;
}) {
  const { t } = useTranslation();
  const options = [...new Set([...REMINDER_PRESETS, ...offsets])].sort((a, b) => a - b);

  function toggle(offset: number): void {
    onChange(
      offsets.includes(offset)
        ? offsets.filter((value) => value !== offset)
        : [...offsets, offset].sort((a, b) => a - b),
    );
  }

  return (
    <div className="form-section">
      <div className="form-section__title">
        <strong>{t("work.reminder.title")}</strong>
        <span className="muted">{t("work.reminder.hint")}</span>
      </div>
      <fieldset className="reminder-chips" aria-label={t("work.reminder.aria")}>
        {options.map((offset) => {
          const active = offsets.includes(offset);
          return (
            <button
              key={offset}
              type="button"
              className={`reminder-chip${active ? " is-active" : ""}`}
              aria-pressed={active}
              disabled={disabled}
              onClick={() => toggle(offset)}
            >
              <Icon name="bell" />
              {reminderOffsetLabel(offset)}
            </button>
          );
        })}
      </fieldset>
      <div className="cal-note">
        <Icon name="bell" />
        {disabled ? t("work.reminder.disabled") : t("work.reminder.enabled")}
      </div>
    </div>
  );
}
