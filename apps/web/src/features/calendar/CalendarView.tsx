import { useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import FullCalendar, { joinClassNames, type CalendarRef } from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import listPlugin from "@fullcalendar/react/list";
import multiMonthPlugin from "@fullcalendar/react/multimonth";
import interactionPlugin from "@fullcalendar/react/interaction";
import zhCnLocale from "@fullcalendar/react/locales/zh-cn";
import "@fullcalendar/react/skeleton.css";
import "./calendar.css";
import type { CalendarEvent, CalendarScope } from "@pdca/shared";
import { Icon } from "../../lib/ui";

export type CalendarViewMode = "month" | "week" | "year" | "list";
export type CalendarRange = { from: number; to: number };

const FC_VIEW: Record<CalendarViewMode, string> = {
  month: "dayGridMonth",
  week: "timeGridWeek",
  year: "multiMonthYear",
  list: "listMonth",
};

const VIEW_OPTIONS: Array<{ value: CalendarViewMode; label: string }> = [
  { value: "week", label: "周" },
  { value: "month", label: "月" },
  { value: "year", label: "年" },
  { value: "list", label: "日程" },
];

const LEGEND: Array<{ kind: CalendarEvent["kind"]; label: string }> = [
  { kind: "task", label: "任务" },
  { kind: "recurring", label: "定期任务" },
  { kind: "checkin", label: "目标检查" },
  { kind: "done", label: "已完成" },
  { kind: "overdue", label: "已逾期" },
];

const WEEKDAY_NAMES = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const WEEKDAY_BRIEF = ["日", "一", "二", "三", "四", "五", "六"];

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
  const calendarRef = useRef<CalendarRef>(null);
  const maxEvents = useMaxEvents();
  const [title, setTitle] = useState("");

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
    <section className="card cal-card" aria-label="工作安排日历">
      <div className="cal-head">
        <div>
          <div className="eyebrow">日程 · CALENDAR</div>
          <h2>
            {title || "…"} <span className="cal-range">{rangeLabel}</span>
          </h2>
          <p>
            {view === "year"
              ? "点击日期在右侧查看当天安排；选择日期后切到「月」查看该月详情。"
              : "点击日期查看当天全部安排；较多时显示「更多」。"}
          </p>
        </div>
        <div className="cal-tools">
          <div className="cal-seg" role="tablist" aria-label="日历视图">
            {VIEW_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="tab"
                aria-selected={view === option.value}
                className={view === option.value ? "is-active" : ""}
                onClick={() => switchView(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="cal-nav">
            <button
              type="button"
              aria-label="上一段时间"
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
              今天
            </button>
            <button
              type="button"
              aria-label="下一段时间"
              onClick={() => calendarRef.current?.getApi().next()}
            >
              ›
            </button>
          </div>
        </div>
      </div>

      <div className="cal-filterbar">
        <div className="cal-scope" role="tablist" aria-label="日历范围">
          <button
            type="button"
            role="tab"
            aria-selected={scope === "mine"}
            className={`cal-scope-chip${scope === "mine" ? " is-active" : ""}`}
            onClick={() => onScopeChange("mine")}
          >
            我负责的 {scope === "mine" && <b>{scopeCount}</b>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === "all"}
            className={`cal-scope-chip${scope === "all" ? " is-active" : ""}`}
            onClick={() => onScopeChange("all")}
          >
            项目全部 {scope === "all" && <b>{scopeCount}</b>}
          </button>
        </div>
        <div className="cal-legend">
          {LEGEND.map((item) => (
            <span key={item.kind}>
              <i className={`cal-dot cal-dot--${item.kind}`} />
              {item.label}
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
          firstDay={1}
          locale={zhCnLocale}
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
            info.view.type === "multiMonthYear" ? `+${info.num}` : `+${info.num} 更多`
          }
          tableClass="pdcal-table"
          tableHeaderClass="pdcal-table-head"
          tableBodyClass="pdcal-table-body"
          dayHeaderClass="pdcal-dow"
          dayHeaderInnerClass="pdcal-dow-inner"
          dayHeaderRowClass="pdcal-dow-row"
          dayHeaderDividerClass="pdcal-divider"
          dayHeaderContent={(info) => {
            if (info.view.type === "multiMonthYear") return WEEKDAY_BRIEF[info.dow] ?? "";
            if (info.view.type === "dayGridMonth") return WEEKDAY_NAMES[info.dow] ?? "";
            return (
              <span className="pdcal-day-head">
                <b>{WEEKDAY_NAMES[info.dow] ?? ""}</b>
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
              {info.isToday && <span className="pdcal-today-tag">今天</span>}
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
          allDayHeaderContent={() => "全天"}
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
          noEventsContent={() => "这段时间没有安排"}
        />
      </div>

      <div className="cal-foot">
        <span>
          <Icon name="bell" />
          界面内提醒已开启 · 只在这页和右上角铃铛中显示
        </span>
        <span>
          <b>{overdueCount} 项已逾期</b> · 点击日期切换右侧详情
        </span>
      </div>
    </section>
  );
}
