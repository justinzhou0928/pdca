import { useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import FullCalendar, { joinClassNames, type CalendarRef } from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import listPlugin from "@fullcalendar/react/list";
import multiMonthPlugin from "@fullcalendar/react/multimonth";
import interactionPlugin from "@fullcalendar/react/interaction";
import zhCnLocale from "@fullcalendar/react/locales/zh-cn";
import enLocale from "@fullcalendar/react/locales/en";
import "@fullcalendar/react/skeleton.css";
import "./calendar.css";
import type { CalendarEvent, CalendarScope } from "@pdca/shared";
import { Icon } from "../../lib/ui";
import { formatWeekdayNarrow, formatWeekdayShort } from "../../lib/format";

export type CalendarViewMode = "month" | "week" | "year" | "list";
export type CalendarRange = { from: number; to: number };

const FC_VIEW: Record<CalendarViewMode, string> = {
  month: "dayGridMonth",
  week: "timeGridWeek",
  year: "multiMonthYear",
  list: "listMonth",
};

const VIEW_OPTIONS: Array<{ value: CalendarViewMode; label: string }> = [
  { value: "week", label: "today.calendar.view.week" },
  { value: "month", label: "today.calendar.view.month" },
  { value: "year", label: "today.calendar.view.year" },
  { value: "list", label: "today.calendar.view.list" },
];

const LEGEND: Array<{ kind: CalendarEvent["kind"]; label: string }> = [
  { kind: "task", label: "today.calendar.legend.task" },
  { kind: "recurring", label: "today.calendar.legend.recurring" },
  { kind: "checkin", label: "today.calendar.legend.checkin" },
  { kind: "objective_due", label: "today.calendar.legend.objectiveDue" },
  { kind: "done", label: "today.calendar.legend.done" },
  { kind: "overdue", label: "today.calendar.legend.overdue" },
];

export function localDateKey(value: Date | number | string): string {
  return dayjs(value).format("YYYY-MM-DD");
}

/** Short laptop screens show one event per month cell; taller ones show two. */
function useMaxEvents(): number {
  const [max, setMax] = useState(() => (window.innerHeight < 820 ? 1 : 2));
  useEffect(() => {
    const sync = () => setMax(window.innerHeight < 820 ? 1 : 2);
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);
  return max;
}

interface CalendarViewProps {
  events: CalendarEvent[];
  view: CalendarViewMode;
  selectedDate: string;
  scope: CalendarScope;
  onScopeChange: (scope: CalendarScope) => void;
  onViewChange: (view: CalendarViewMode) => void;
  onSelectDate: (date: string) => void;
  onEventClick: (event: CalendarEvent) => void;
  onRangeChange: (range: CalendarRange) => void;
  rangeLabel: string;
  scopeCount: number;
  overdueCount: number;
  loading?: boolean;
}

function EventChip({ event }: { event: CalendarEvent }) {
  return (
    <span className={`cal-chip cal-chip--${event.kind}`}>
      <i className="cal-dot" />
      {event.kind === "recurring" && <Icon name="repeat" />}
      {!event.allDay && <span className="time">{dayjs(event.at).format("HH:mm")}</span>}
      <span className="title">{event.title}</span>
    </span>
  );
}

/** Year view compresses each event to a thin, colored bar so 12 months stay scannable. */
function YearEventBar({ event }: { event: CalendarEvent }) {
  return <i className={`cal-year-bar cal-year-bar--${event.kind}`} title={event.title} />;
}

export function CalendarView({
  events,
  view,
  selectedDate,
  scope,
  onScopeChange,
  onViewChange,
  onSelectDate,
  onEventClick,
  onRangeChange,
  rangeLabel,
  scopeCount,
  overdueCount,
  loading = false,
}: CalendarViewProps) {
  const { t, i18n } = useTranslation();
  const calendarRef = useRef<CalendarRef>(null);
  const maxEvents = useMaxEvents();
  const [title, setTitle] = useState("");
  const fcLocale = i18n.resolvedLanguage === "zh-CN" ? zhCnLocale : enLocale;

  const fcEvents = useMemo(
    () =>
      events.map((event) => ({
        id: event.key,
        title: event.title,
        start: event.allDay ? localDateKey(event.at) : new Date(event.at),
        allDay: event.allDay,
        extendedProps: { event },
      })),
    [events],
  );

  function switchView(mode: CalendarViewMode): void {
    if (mode === view) return;
    calendarRef.current?.getApi().changeView(FC_VIEW[mode], selectedDate);
    onViewChange(mode);
  }

  return (
    <section className="card cal-card" aria-label={t("today.calendar.aria")}>
      <div className="cal-head">
        <div>
          <div className="eyebrow">{t("today.calendar.eyebrow")}</div>
          <h2>
            {title || "…"} <span className="cal-range">{rangeLabel}</span>
          </h2>
          <p>{view === "year" ? t("today.calendar.hintYear") : t("today.calendar.hint")}</p>
        </div>
        <div className="cal-tools">
          <div className="cal-seg" role="tablist" aria-label={t("today.calendar.viewAria")}>
            {VIEW_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="tab"
                aria-selected={view === option.value}
                className={view === option.value ? "is-active" : ""}
                onClick={() => switchView(option.value)}
              >
                {t(option.label)}
              </button>
            ))}
          </div>
          <div className="cal-nav">
            <button
              type="button"
              aria-label={t("today.calendar.prevAria")}
              onClick={() => calendarRef.current?.getApi().prev()}
            >
              ‹
            </button>
            <button
              className="cal-today-btn"
              type="button"
              onClick={() => {
                calendarRef.current?.getApi().today();
                onSelectDate(localDateKey(Date.now()));
              }}
            >
              {t("today.calendar.today")}
            </button>
            <button
              type="button"
              aria-label={t("today.calendar.nextAria")}
              onClick={() => calendarRef.current?.getApi().next()}
            >
              ›
            </button>
          </div>
        </div>
      </div>

      <div className="cal-filterbar">
        <div className="cal-scope" role="tablist" aria-label={t("today.calendar.scopeAria")}>
          <button
            type="button"
            role="tab"
            aria-selected={scope === "mine"}
            className={`cal-scope-chip${scope === "mine" ? " is-active" : ""}`}
            onClick={() => onScopeChange("mine")}
          >
            {t("today.calendar.scopeMine")} {scope === "mine" && <b>{scopeCount}</b>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === "all"}
            className={`cal-scope-chip${scope === "all" ? " is-active" : ""}`}
            onClick={() => onScopeChange("all")}
          >
            {t("today.calendar.scopeAll")} {scope === "all" && <b>{scopeCount}</b>}
          </button>
        </div>
        <div className="cal-legend">
          {LEGEND.map((item) => (
            <span key={item.kind}>
              <i className={`cal-dot cal-dot--${item.kind}`} />
              {t(item.label)}
            </span>
          ))}
        </div>
      </div>

      <div className={`pdcal-wrap pdcal-wrap--${view}${loading ? " is-loading" : ""}`}>
        <FullCalendar
          ref={calendarRef}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, multiMonthPlugin, interactionPlugin]}
          initialView={FC_VIEW[view]}
          initialDate={selectedDate}
          locale={fcLocale}
          headerToolbar={false}
          footerToolbar={false}
          height="100%"
          expandRows
          fixedWeekCount={false}
          dayMaxEvents={maxEvents}
          views={{ multiMonthYear: { dayMaxEvents: 3 } }}
          multiMonthMaxColumns={4}
          singleMonthMinWidth={188}
          singleMonthTitleFormat={{ month: "short" }}
          singleMonthClass="pdcal-month"
          singleMonthHeaderClass="pdcal-month-head"
          singleMonthHeaderInnerClass="pdcal-month-head-inner"
          eventDisplay="block"
          events={fcEvents}
          className="pdcal-root"
          datesSet={(info) => {
            setTitle(info.view.title);
            onRangeChange({ from: info.start.getTime(), to: info.end.getTime() - 1 });
          }}
          dateClick={(info) => onSelectDate(localDateKey(info.date))}
          moreLinkClick={(info) => {
            onSelectDate(localDateKey(info.date));
          }}
          eventClick={(info) => onEventClick(info.event.extendedProps.event as CalendarEvent)}
          eventClass={(info) =>
            `cal-ev cal-ev--${(info.event.extendedProps.event as CalendarEvent).kind}`
          }
          rowEventClass="cal-row-ev"
          columnEventClass="cal-col-ev"
          listItemEventClass="cal-list-ev"
          eventContent={(info) => {
            const event = info.event.extendedProps.event as CalendarEvent;
            return view === "year" ? <YearEventBar event={event} /> : <EventChip event={event} />;
          }}
          moreLinkClass="cal-more"
          moreLinkInnerClass="cal-more-inner"
          rowMoreLinkClass="cal-more"
          rowMoreLinkInnerClass="cal-more-inner"
          moreLinkContent={(info) =>
            info.view.type === "multiMonthYear"
              ? t("today.calendar.moreShort", { count: info.num })
              : t("today.calendar.more", { count: info.num })
          }
          tableClass="pdcal-table"
          tableHeaderClass="pdcal-table-head"
          tableBodyClass="pdcal-table-body"
          dayHeaderClass="pdcal-dow"
          dayHeaderInnerClass="pdcal-dow-inner"
          dayHeaderRowClass="pdcal-dow-row"
          dayHeaderDividerClass="pdcal-divider"
          dayHeaderContent={(info) => {
            if (info.view.type === "multiMonthYear") return formatWeekdayNarrow(info.date);
            if (info.view.type === "dayGridMonth") return formatWeekdayShort(info.date);
            return (
              <span className="pdcal-day-head">
                <b>{formatWeekdayShort(info.date)}</b>
                <small>{dayjs(info.date).format("M/D")}</small>
              </span>
            );
          }}
          dayRowClass="pdcal-week"
          dayCellClass={(info) =>
            joinClassNames(
              "pdcal-day",
              info.isOther && "is-outside",
              info.isToday && "is-today",
              (info.date.getDay() === 0 || info.date.getDay() === 6) && "is-weekend",
              localDateKey(info.date) === selectedDate && "is-selected",
            )
          }
          dayCellTopClass="pdcal-day-top"
          dayCellTopInnerClass="pdcal-day-num"
          dayCellTopContent={(info) => (
            <span className="pdcal-day-label">
              <span className="pdcal-day-number">{info.dayNumberText || info.text}</span>
              {info.isToday && <span className="pdcal-today-tag">{t("today.calendar.today")}</span>}
            </span>
          )}
          dayCellInnerClass="pdcal-day-inner"
          dayCellBottomClass="pdcal-day-bottom"
          slotLaneClass={({ isMinor }) => joinClassNames("pdcal-slot-lane", isMinor && "is-minor")}
          slotHeaderClass="pdcal-slot-head"
          slotHeaderInnerClass="pdcal-slot-head-inner"
          slotHeaderDividerClass="pdcal-slot-divider"
          slotHeaderFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          allDaySlot
          allDayHeaderClass="pdcal-allday-head"
          allDayHeaderInnerClass="pdcal-allday-head-inner"
          allDayHeaderContent={() => t("today.calendar.allDay")}
          allDayDividerClass="pdcal-divider"
          nowIndicator
          scrollTime="08:00:00"
          slotMinTime="06:00:00"
          slotMaxTime="24:00:00"
          slotDuration="00:30:00"
          slotHeaderInterval="01:00:00"
          slotMinHeight={24}
          listDaysClass="pdcal-list-days"
          listDayClass="pdcal-list-day"
          listDayHeaderClass="pdcal-list-day-head"
          listDayHeaderInnerClass="pdcal-list-day-head-inner"
          listDayFormat={{ month: "long", day: "numeric", weekday: "short" }}
          listDayAltFormat={false}
          listDayBodyClass="pdcal-list-day-body"
          noEventsClass="pdcal-no-events"
          noEventsInnerClass="pdcal-no-events-inner"
          noEventsContent={() => t("today.calendar.noEvents")}
        />
      </div>

      <div className="cal-foot">
        <span>
          <Icon name="bell" />
          {t("today.calendar.footerReminder")}
        </span>
        <span>
          <b>{t("today.calendar.footerOverdue", { count: overdueCount })}</b> ·{" "}
          {t("today.calendar.footerHint")}
        </span>
      </div>
    </section>
  );
}
