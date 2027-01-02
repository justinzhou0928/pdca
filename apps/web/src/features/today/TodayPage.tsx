import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import type { CalendarEvent, CalendarScope, ObjectiveSummary, WorkItem } from "@pdca/shared";
import { ApiError, calendarApi, objectivesApi, remindersApi, workItemsApi } from "../../api/client";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { formatLongDate } from "../../lib/format";
import { ErrorPanel, Icon } from "../../lib/ui";
import { PageHero } from "../../components/PageHero";
import { DayRail } from "../calendar/DayRail";
import {
  CalendarView,
  localDateKey,
  type CalendarRange,
  type CalendarViewMode,
} from "../calendar/CalendarView";
import { CheckInDrawer } from "../objectives/CheckInDrawer";
import { WorkItemDialog } from "../work/WorkItemDialog";

interface ReminderAction {
  kind: "read" | "snooze" | "readAll";
  ids?: number[];
}

function isActiveObjective(objective: ObjectiveSummary): boolean {
  return ["on_track", "caution", "off_track"].includes(objective.status);
}

export function TodayPage() {
  const { t } = useTranslation();
  const { currentProject, can } = useProject();
  const projectId = currentProject?.id;
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const today = useMemo(() => dayjs().format("YYYY-MM-DD"), []);
  const [view, setView] = useState<CalendarViewMode>("month");
  const [scope, setScope] = useState<CalendarScope>("mine");
  const [selectedDate, setSelectedDate] = useState(today);
  const [range, setRange] = useState<CalendarRange | null>(null);
  const [checking, setChecking] = useState<ObjectiveSummary | null>(null);
  const [creatingDate, setCreatingDate] = useState<string | null>(null);
  const [editing, setEditing] = useState<WorkItem | null>(null);

  const objectivesQuery = useQuery({
    queryKey: ["objectives", projectId],
    queryFn: () => objectivesApi.list(projectId!),
    enabled: Boolean(projectId),
  });
  const remindersQuery = useQuery({
    queryKey: ["reminders", projectId],
    queryFn: () => remindersApi.listDue(projectId!),
    enabled: Boolean(projectId),
    refetchInterval: 60_000,
  });
  const calendarQuery = useQuery({
    queryKey: ["calendar", projectId, range?.from, range?.to, scope],
    queryFn: () => calendarApi.range(projectId!, range!.from, range!.to, scope),
    enabled: Boolean(projectId && range),
    // Reuse the previous range only within the same project; never show project A's events
    // while project B is selected.
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === projectId ? previousData : undefined,
  });

  const reminderMutation = useMutation({
    mutationFn: async (action: ReminderAction) => {
      if (!projectId) throw new Error(t("objectives.checkin.error.projectRequired"));
      if (action.kind === "readAll") {
        await remindersApi.readAll(projectId);
        return;
      }
      const ids = action.ids ?? [];
      if (action.kind === "read")
        await Promise.all(ids.map((id) => remindersApi.read(projectId, id)));
      else await Promise.all(ids.map((id) => remindersApi.snooze(projectId, id, 10)));
    },
    onSuccess: (_data, action) => {
      if (projectId) {
        void queryClient.invalidateQueries({ queryKey: ["reminders", projectId] });
        void queryClient.invalidateQueries({ queryKey: ["calendar", projectId] });
      }
      const message =
        action.kind === "snooze"
          ? t("today.toast.snoozed")
          : action.kind === "read"
            ? t("today.toast.read")
            : t("today.toast.readAll");
      toast.showToast(message);
    },
    onError: (error) =>
      toast.showToast(error instanceof ApiError ? error.message : t("today.toast.reminderFailed")),
  });

  function handleRange(next: CalendarRange): void {
    setRange((previous) =>
      previous && previous.from === next.from && previous.to === next.to ? previous : next,
    );
    setSelectedDate((current) => {
      const currentMs = dayjs(current).valueOf();
      if (currentMs >= next.from && currentMs <= next.to) return current;
      const todayMs = dayjs().startOf("day").valueOf();
      if (todayMs >= next.from && todayMs <= next.to) return today;
      // Year views start on the first week's Monday (late December), so pick January 1 instead.
      if (next.to - next.from > 100 * 86_400_000) {
        return `${dayjs(next.from + 7 * 86_400_000).year()}-01-01`;
      }
      return localDateKey(next.from);
    });
  }

  async function openEvent(event: CalendarEvent): Promise<void> {
    if (event.kind === "objective_due") {
      navigate(`/objectives/${event.id}`);
      return;
    }
    if (event.kind === "checkin") {
      const objective = objectives.find((item) => item.id === event.id);
      if (!objective) {
        navigate(`/objectives/${event.id}`);
        return;
      }
      if (can("objective:checkin") && isActiveObjective(objective)) setChecking(objective);
      else navigate(`/objectives/${objective.id}`);
      return;
    }
    if (!can("work_item:update")) {
      if (event.objectiveId) navigate(`/objectives/${event.objectiveId}`);
      else navigate("/tasks");
      return;
    }
    try {
      if (!projectId) return;
      setEditing(await workItemsApi.get(projectId, event.id));
    } catch (error) {
      toast.showToast(error instanceof ApiError ? error.message : t("today.taskLoadFailed"));
    }
  }

  const calendarData = calendarQuery.data;
  const events = useMemo(() => calendarData?.events ?? [], [calendarData]);
  const overdue = calendarData?.overdue ?? [];
  const objectives = objectivesQuery.data ?? [];
  const dueCount = remindersQuery.data?.dueCount ?? 0;
  const dueReminderIds = useMemo(
    () => new Set((remindersQuery.data?.items ?? []).map((reminder) => reminder.id)),
    [remindersQuery.data],
  );
  const dayEvents = useMemo(
    () => events.filter((event) => dayjs(event.at).format("YYYY-MM-DD") === selectedDate),
    [events, selectedDate],
  );

  if (calendarQuery.isError && !calendarData) {
    return (
      <ErrorPanel
        message={t("today.loadFailed", { message: calendarQuery.error.message })}
        onRetry={() => void calendarQuery.refetch()}
      />
    );
  }

  const monthKey = range
    ? dayjs(range.from + 7 * 86_400_000).format("YYYY-MM")
    : dayjs().format("YYYY-MM");
  const yearKey = range ? dayjs(range.from + 7 * 86_400_000).year() : dayjs().year();
  const periodCount =
    view === "week"
      ? events.length
      : view === "year"
        ? events.filter((event) => dayjs(event.at).year() === yearKey).length
        : events.filter((event) => dayjs(event.at).format("YYYY-MM") === monthKey).length;
  const checkinCount = events.filter((event) => event.kind === "checkin").length;
  const scopeCount = events.filter(
    (event) => event.kind !== "checkin" && event.kind !== "objective_due",
  ).length;
  const loading = calendarQuery.isFetching && Boolean(calendarData);

  return (
    <div className="page today-page">
      <PageHero
        icon="sun"
        variant="today"
        eyebrow={t("today.eyebrow", { date: formatLongDate(Date.now()) })}
        title={
          <>
            {t("today.titleBefore")}
            <span className="page-hero__accent">{t("today.titleAccent")}</span>
            {t("today.titleAfter")}
          </>
        }
        meta={
          <div className="today-summary">
            <span className="today-summary__chip">
              <i className="cal-dot cal-dot--checkin" />
              {t("today.summary.dueChecks")} <b>{checkinCount}</b>
            </span>
            <span className="today-summary__chip">
              <i className="cal-dot cal-dot--overdue" />
              {t("today.summary.overdue")} <b>{overdue.length}</b>
            </span>
            <span className="today-summary__chip">
              <Icon name="bell" />
              {t("today.summary.reminders")} <b>{dueCount}</b>
            </span>
          </div>
        }
        actions={
          can("objective:create") || can("work_item:create") ? (
            <>
              {can("objective:create") && (
                <Link className="btn" to="/objectives">
                  <Icon name="target" /> {t("today.actions.newObjective")}
                </Link>
              )}
              {can("work_item:create") && (
                <button
                  className="btn btn--primary"
                  type="button"
                  onClick={() => setCreatingDate(selectedDate)}
                >
                  <Icon name="plus" /> {t("today.actions.newTask")}
                </button>
              )}
            </>
          ) : undefined
        }
      />

      <div className="today-cockpit">
        <CalendarView
          events={events}
          view={view}
          selectedDate={selectedDate}
          scope={scope}
          onScopeChange={setScope}
          onViewChange={setView}
          onSelectDate={setSelectedDate}
          onEventClick={(event) => void openEvent(event)}
          onRangeChange={handleRange}
          rangeLabel={
            view === "week"
              ? t("today.calendar.rangeWeek", { count: periodCount })
              : view === "year"
                ? t("today.calendar.rangeYear", { count: periodCount })
                : t("today.calendar.rangeMonth", { count: periodCount })
          }
          scopeCount={scopeCount}
          overdueCount={overdue.length}
          loading={loading}
        />
        <DayRail
          selectedDate={selectedDate}
          today={today}
          dayEvents={dayEvents}
          overdue={overdue}
          objectives={objectives}
          dueReminderIds={dueReminderIds}
          dueCount={dueCount}
          canCheckIn={can("objective:checkin")}
          busy={reminderMutation.isPending}
          onCheckIn={setChecking}
          onOpenEvent={(event) => void openEvent(event)}
          onRead={(ids) => reminderMutation.mutate({ kind: "read", ids })}
          onSnooze={(ids) => reminderMutation.mutate({ kind: "snooze", ids })}
          onReadAll={() => reminderMutation.mutate({ kind: "readAll" })}
        />
      </div>

      {creatingDate !== null && can("work_item:create") && (
        <WorkItemDialog
          objectiveId={null}
          initialDate={creatingDate}
          onClose={() => setCreatingDate(null)}
        />
      )}
      {editing && can("work_item:update") && (
        <WorkItemDialog
          objectiveId={editing.objectiveId}
          existing={editing}
          onClose={() => setEditing(null)}
        />
      )}
      {checking && <CheckInDrawer objective={checking} onClose={() => setChecking(null)} />}
    </div>
  );
}
