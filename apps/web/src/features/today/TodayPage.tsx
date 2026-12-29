import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import type { CalendarEvent, CalendarScope, ObjectiveSummary, WorkItem } from "@pdca/shared";
import { ApiError, calendarApi, objectivesApi, remindersApi, workItemsApi } from "../../api/client";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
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
  const [creating, setCreating] = useState(false);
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
      if (!projectId) throw new Error("请选择项目");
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
          ? "10 分钟后再提醒你"
          : action.kind === "read"
            ? "已标记为知道了"
            : "到期提醒已全部标为已读";
      toast.showToast(message);
    },
    onError: (error) =>
      toast.showToast(error instanceof ApiError ? error.message : "处理提醒失败，请重试"),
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
      toast.showToast(error instanceof ApiError ? error.message : "任务加载失败，请重试");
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
        message={`日历加载失败：${calendarQuery.error.message}`}
        onRetry={() => void calendarQuery.refetch()}
      />
    );
  }

  const monthKey = range
    ? dayjs(range.from + 7 * 86_400_000).format("YYYY-MM")
    : dayjs().format("YYYY-MM");
  const yearKey = range ? dayjs(range.from + 7 * 86_400_000).year() : dayjs().year();
  const periodLabel = view === "week" ? "本周" : view === "year" ? "本年" : "本月";
  const periodCount =
    view === "week"
      ? events.length
      : view === "year"
        ? events.filter((event) => dayjs(event.at).year() === yearKey).length
        : events.filter((event) => dayjs(event.at).format("YYYY-MM") === monthKey).length;
  const checkinCount = events.filter((event) => event.kind === "checkin").length;
  const scopeCount = events.filter((event) => event.kind !== "checkin").length;
  const loading = calendarQuery.isFetching && Boolean(calendarData);

  return (
    <div className="page today-page">
      <PageHero
        icon="sun"
        variant="today"
        eyebrow={`今日 · ${dayjs().format("M月D日 dddd")}`}
        title={
          <>
            今天，把<span className="page-hero__accent">重要的事</span>往前推一步
          </>
        }
        meta={
          <div className="today-summary">
            <span className="today-summary__chip">
              <i className="cal-dot cal-dot--checkin" />
              待检查 <b>{checkinCount}</b>
            </span>
            <span className="today-summary__chip">
              <i className="cal-dot cal-dot--overdue" />
              已逾期 <b>{overdue.length}</b>
            </span>
            <span className="today-summary__chip">
              <Icon name="bell" />
              提醒 <b>{dueCount}</b>
            </span>
          </div>
        }
        actions={
          can("objective:create") || can("work_item:create") ? (
            <>
              {can("objective:create") && (
                <Link className="btn" to="/objectives">
                  <Icon name="target" /> 新建目标
                </Link>
              )}
              {can("work_item:create") && (
                <button
                  className="btn btn--primary"
                  type="button"
                  onClick={() => setCreating(true)}
                >
                  <Icon name="plus" /> 新建任务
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
            view === "year" ? `共 ${periodCount} 项安排` : `${periodLabel} ${periodCount} 项安排`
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

      {creating && can("work_item:create") && (
        <WorkItemDialog objectiveId={null} onClose={() => setCreating(false)} />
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
