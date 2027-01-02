import { useEffect, useState } from "react";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import type {
  CalendarEvent,
  ObjectiveSummary,
  ObjectiveStatus,
  WorkItemStatus,
} from "@pdca/shared";
import {
  formatDateTime,
  formatMonthDay,
  formatWeekday,
  OBJECTIVE_STATUS,
  reminderOffsetLabel,
  WORK_STATUS,
} from "../../lib/format";
import { Icon } from "../../lib/ui";

type RailTab = "all" | "due" | "overdue";

interface DayRailProps {
  selectedDate: string;
  today: string;
  dayEvents: CalendarEvent[];
  overdue: CalendarEvent[];
  objectives: ObjectiveSummary[];
  dueReminderIds: Set<number>;
  dueCount: number;
  canCheckIn: boolean;
  busy: boolean;
  onCheckIn: (objective: ObjectiveSummary) => void;
  onOpenEvent: (event: CalendarEvent) => void;
  onRead: (reminderIds: number[]) => void;
  onSnooze: (reminderIds: number[]) => void;
  onReadAll: () => void;
}

function eventStatusLabel(event: CalendarEvent): string {
  if (event.kind === "checkin" || event.kind === "objective_due") {
    return OBJECTIVE_STATUS[event.status as ObjectiveStatus]?.label ?? "";
  }
  return WORK_STATUS[event.status as WorkItemStatus]?.label ?? "";
}

export function DayRail({
  selectedDate,
  today,
  dayEvents,
  overdue,
  objectives,
  dueReminderIds,
  dueCount,
  canCheckIn,
  busy,
  onCheckIn,
  onOpenEvent,
  onRead,
  onSnooze,
  onReadAll,
}: DayRailProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<RailTab>("all");
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the rail tab whenever the selected day changes
  useEffect(() => setTab("all"), [selectedDate]);

  const overdueKeys = new Set(overdue.map((event) => event.key));
  const allItems = [...overdue, ...dayEvents.filter((event) => !overdueKeys.has(event.key))];
  const dueItems = allItems.filter((event) =>
    event.reminders.some((reminder) => dueReminderIds.has(reminder.id)),
  );
  const visible = tab === "all" ? allItems : tab === "due" ? dueItems : overdue;
  const dayDueCount = dayEvents.reduce(
    (total, event) =>
      total + event.reminders.filter((reminder) => dueReminderIds.has(reminder.id)).length,
    0,
  );
  const date = dayjs(selectedDate);
  const isToday = selectedDate === today;
  const tabs: Array<{ value: RailTab; label: string; count: number }> = [
    { value: "all", label: t("today.rail.tab.all"), count: allItems.length },
    { value: "due", label: t("today.rail.tab.due"), count: dueItems.length },
    { value: "overdue", label: t("today.rail.tab.overdue"), count: overdue.length },
  ];

  const emptyText: Record<RailTab, { title: string; hint: string }> = {
    all: { title: t("today.rail.empty.all.title"), hint: t("today.rail.empty.all.hint") },
    due: { title: t("today.rail.empty.due.title"), hint: t("today.rail.empty.due.hint") },
    overdue: {
      title: t("today.rail.empty.overdue.title"),
      hint: t("today.rail.empty.overdue.hint"),
    },
  };

  return (
    <aside className="card cal-rail" aria-label={t("today.rail.aria")}>
      <div className="cal-rail__head">
        <div>
          <div className="eyebrow">{t("today.rail.eyebrow")}</div>
          <h2>
            {formatMonthDay(date.toDate())}{" "}
            <span>
              {formatWeekday(date.toDate())}
              {isToday ? t("today.rail.todaySuffix") : ""}
            </span>
          </h2>
          <p>
            {t("today.rail.summary", {
              dayCount: dayEvents.length,
              reminderCount: dayDueCount,
              overdueCount: overdue.length,
            })}
          </p>
        </div>
        <span
          className="cal-rail__badge"
          role="img"
          aria-label={t("today.rail.badge", { count: dueCount })}
        >
          <Icon name="bell" />
          {dueCount}
        </span>
      </div>

      <div className="cal-rail__tabs" role="tablist" aria-label={t("today.rail.aria")}>
        {tabs.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={tab === item.value}
            className={`cal-rail__tab${tab === item.value ? " is-active" : ""}`}
            onClick={() => setTab(item.value)}
          >
            {item.label} <b>{item.count}</b>
          </button>
        ))}
      </div>
      <div className="cal-rail__list">
        {visible.length === 0 ? (
          <div className="cal-rail__empty">
            <strong>{emptyText[tab].title}</strong>
            {emptyText[tab].hint}
          </div>
        ) : (
          visible.map((event) => {
            const dueIds = event.reminders
              .filter((reminder) => dueReminderIds.has(reminder.id))
              .map((reminder) => reminder.id);
            const pending = event.reminders.filter((reminder) => reminder.status === "pending");
            const objective =
              event.kind === "checkin"
                ? objectives.find((item) => item.id === event.id)
                : undefined;
            const activeObjective =
              objective && ["on_track", "caution", "off_track"].includes(objective.status)
                ? objective
                : undefined;
            const onSelectedDay = dayjs(event.at).format("YYYY-MM-DD") === selectedDate;
            const timeLabel =
              event.kind === "overdue"
                ? t("today.rail.time.overdue")
                : event.allDay
                  ? t("today.rail.time.allDay")
                  : dayjs(event.at).format("HH:mm");
            const metaParts = [
              eventStatusLabel(event),
              event.owner?.name ?? t("common.unassigned"),
              event.kind === "checkin" || event.kind === "objective_due"
                ? event.progress != null
                  ? t("today.rail.progress", { percent: event.progress })
                  : null
                : (event.objectiveTitle ?? t("today.rail.standalone")),
            ].filter(Boolean);
            return (
              <div key={event.key} className={`cal-item cal-item--${event.kind}`}>
                <span className="cal-item__mark" />
                <div className="cal-item__body">
                  <div className="cal-item__top">
                    <span className="cal-item__time">{timeLabel}</span>
                    <button
                      type="button"
                      className="cal-item__title"
                      title={event.title}
                      onClick={() => onOpenEvent(event)}
                    >
                      {event.title}
                    </button>
                    {event.kind === "recurring" && (
                      <span className="cal-item__badge">
                        <Icon name="repeat" /> {t("today.rail.recurring")}
                      </span>
                    )}
                    {event.kind === "overdue" && (
                      <span className="cal-tag">{t("today.rail.tag.overdue")}</span>
                    )}
                    {dueIds.length > 0 && (
                      <span className="cal-tag cal-tag--due">{t("today.rail.tag.due")}</span>
                    )}
                  </div>

                  <div className="cal-item__meta">
                    <span>{metaParts.join(" · ")}</span>
                  </div>
                  {(event.kind === "overdue" || !onSelectedDay) && (
                    <div className="cal-item__meta">
                      <span>{t("today.rail.dueAt", { date: formatDateTime(event.at) })}</span>
                    </div>
                  )}
                  {dueIds.length > 0 ? (
                    <div className="cal-item__meta">
                      <span className="cal-item__reminder is-due">
                        <Icon name="bell" />
                        {t("today.rail.reminderLabel", {
                          offsets: event.reminders
                            .filter((reminder) => dueReminderIds.has(reminder.id))
                            .map((reminder) => reminderOffsetLabel(reminder.offsetMinutes))
                            .join(", "),
                        })}
                      </span>
                    </div>
                  ) : pending.length > 0 ? (
                    <div className="cal-item__meta">
                      <span className="cal-item__reminder">
                        <Icon name="bell" />
                        {t("today.rail.reminderLabel", {
                          offsets: pending
                            .map((reminder) => reminderOffsetLabel(reminder.offsetMinutes))
                            .join(", "),
                        })}
                      </span>
                    </div>
                  ) : event.kind === "overdue" ? (
                    <div className="cal-item__meta">
                      <span className="cal-item__reminder is-due">
                        <Icon name="bell" />
                        {t("today.rail.overdueUnhandled")}
                      </span>
                    </div>
                  ) : null}
                  {event.kind === "checkin" && event.progress != null && (
                    <div className="cal-item__progress">
                      <span style={{ width: `${Math.max(0, Math.min(100, event.progress))}%` }} />
                    </div>
                  )}
                </div>

                {(dueIds.length > 0 || (activeObjective && canCheckIn)) && (
                  <div className="cal-item__actions">
                    {dueIds.length > 0 && (
                      <>
                        <button
                          type="button"
                          className="btn btn--text btn--small"
                          title={t("today.rail.snoozeTitle")}
                          disabled={busy}
                          onClick={() => onSnooze(dueIds)}
                        >
                          {t("today.rail.snooze")}
                        </button>
                        <button
                          type="button"
                          className="btn btn--text btn--small"
                          disabled={busy}
                          onClick={() => onRead(dueIds)}
                        >
                          {t("today.rail.ack")}
                        </button>
                      </>
                    )}
                    {activeObjective && canCheckIn && (
                      <button
                        type="button"
                        className="btn btn--primary btn--small"
                        onClick={() => onCheckIn(activeObjective)}
                      >
                        {t("today.rail.checkIn")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="cal-rail__foot">
        <span>
          <Icon name="bell" />
          {t("today.rail.footerNote")}
        </span>
        <button
          type="button"
          className="link-button"
          disabled={busy || dueCount === 0}
          onClick={onReadAll}
        >
          {t("today.rail.readAll")}
        </button>
      </div>
    </aside>
  );
}
