import { useEffect, useState } from "react";
import dayjs from "dayjs";
import type {
  CalendarEvent,
  ObjectiveSummary,
  ObjectiveStatus,
  WorkItemStatus,
} from "@pdca/shared";
import {
  formatDateTime,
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
  if (event.kind === "checkin") {
    return OBJECTIVE_STATUS[event.status as ObjectiveStatus]?.label ?? "目标检查";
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
    { value: "all", label: "全部", count: allItems.length },
    { value: "due", label: "待提醒", count: dueItems.length },
    { value: "overdue", label: "已逾期", count: overdue.length },
  ];

  const emptyText: Record<RailTab, { title: string; hint: string }> = {
    all: { title: "这一天没有安排", hint: "点击其他日期查看，或新建一个任务。" },
    due: { title: "没有待处理的提醒", hint: "提醒到时间后会出现在这里，以及右上角铃铛中。" },
    overdue: { title: "没有逾期事项", hint: "所有任务都还在截止时间之内。" },
  };

  return (
    <aside className="card cal-rail" aria-label="当天安排">
      <div className="cal-rail__head">
        <div>
          <div className="eyebrow">DATE · 当天安排</div>
          <h2>
            {date.format("M月D日")}{" "}
            <span>
              {date.format("dddd")}
              {isToday ? " · 今天" : ""}
            </span>
          </h2>
          <p>
            {dayEvents.length} 项安排 · {dayDueCount} 条提醒 · {overdue.length} 项逾期
          </p>
        </div>
        <span className="cal-rail__badge" role="img" aria-label={`待处理提醒 ${dueCount} 条`}>
          <Icon name="bell" />
          {dueCount}
        </span>
      </div>

      <div className="cal-rail__tabs" role="tablist" aria-label="当天事项筛选">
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
                ? "逾期"
                : event.allDay
                  ? "全天"
                  : dayjs(event.at).format("HH:mm");
            const metaParts = [
              eventStatusLabel(event),
              event.owner?.name ?? "未分配",
              event.kind === "checkin"
                ? event.progress != null
                  ? `进度 ${event.progress}%`
                  : null
                : (event.objectiveTitle ?? "独立任务"),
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
                        <Icon name="repeat" /> 定期
                      </span>
                    )}
                    {event.kind === "overdue" && <span className="cal-tag">已逾期</span>}
                    {dueIds.length > 0 && <span className="cal-tag cal-tag--due">待提醒</span>}
                  </div>

                  <div className="cal-item__meta">
                    <span>{metaParts.join(" · ")}</span>
                  </div>
                  {(event.kind === "overdue" || !onSelectedDay) && (
                    <div className="cal-item__meta">
                      <span>截止 {formatDateTime(event.at)}</span>
                    </div>
                  )}
                  {dueIds.length > 0 ? (
                    <div className="cal-item__meta">
                      <span className="cal-item__reminder is-due">
                        <Icon name="bell" />
                        提醒：
                        {event.reminders
                          .filter((reminder) => dueReminderIds.has(reminder.id))
                          .map((reminder) => reminderOffsetLabel(reminder.offsetMinutes))
                          .join("、")}
                      </span>
                    </div>
                  ) : pending.length > 0 ? (
                    <div className="cal-item__meta">
                      <span className="cal-item__reminder">
                        <Icon name="bell" />
                        提醒：
                        {pending
                          .map((reminder) => reminderOffsetLabel(reminder.offsetMinutes))
                          .join("、")}
                      </span>
                    </div>
                  ) : event.kind === "overdue" ? (
                    <div className="cal-item__meta">
                      <span className="cal-item__reminder is-due">
                        <Icon name="bell" />
                        逾期未处理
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
                          title="10 分钟后再提醒"
                          disabled={busy}
                          onClick={() => onSnooze(dueIds)}
                        >
                          稍后
                        </button>
                        <button
                          type="button"
                          className="btn btn--text btn--small"
                          disabled={busy}
                          onClick={() => onRead(dueIds)}
                        >
                          知道了
                        </button>
                      </>
                    )}
                    {activeObjective && canCheckIn && (
                      <button
                        type="button"
                        className="btn btn--primary btn--small"
                        onClick={() => onCheckIn(activeObjective)}
                      >
                        写检查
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
          仅界面内提醒，不发送邮件或系统推送
        </span>
        <button
          type="button"
          className="link-button"
          disabled={busy || dueCount === 0}
          onClick={onReadAll}
        >
          全部已读
        </button>
      </div>
    </aside>
  );
}
