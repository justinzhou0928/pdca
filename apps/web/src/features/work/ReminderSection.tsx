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
        <strong>提醒</strong>
        <span className="muted">可选 · 仅界面内</span>
      </div>
      <div className="reminder-chips" role="group" aria-label="提醒提前量">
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
      </div>
      <div className="cal-note">
        <Icon name="bell" />
        {disabled
          ? "先设置截止日期，才能添加提醒。"
          : "提醒到期时显示在今日页的「当天安排」和右上角铃铛中；不会发送邮件、短信或系统推送。"}
      </div>
    </div>
  );
}
