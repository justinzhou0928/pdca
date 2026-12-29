import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { RecurrenceInput, WorkItem, WorkItemStatus } from "@pdca/shared";
import {
  ApiError,
  objectivesApi,
  projectsApi,
  recurringSeriesApi,
  workItemsApi,
} from "../../api/client";
import { invalidateCalendarViews, invalidateObjectiveViews } from "../../lib/cache";
import { dateInputValue, dueAtFromInputs, timeInputValue, WORK_STATUS } from "../../lib/format";
import { useAuth } from "../../lib/auth";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Modal } from "../../lib/ui";
import {
  initialRecurrenceDraft,
  recurrenceInputFromDraft,
  RecurrenceSection,
  type RecurrenceDraft,
} from "./RecurrenceSection";
import { ReminderSection } from "./ReminderSection";
import { RecurringSeriesEditor, type SeriesEditScope } from "./RecurringSeriesScope";
import { TaskScheduleFields } from "./TaskScheduleFields";
import { TaskOwnerField } from "./TaskOwnerField";

/**
 * Unified create/edit task dialog. Creating from Today/tasks can pick an objective,
 * set a recurring rule and choose in-app reminders; subtasks and edits stay single-instance.
 */
export function WorkItemDialog({
  objectiveId,
  parentId = null,
  parentTitle,
  existing,
  initialDate = "",
  onClose,
  onSaved,
}: {
  objectiveId?: number | null;
  parentId?: number | null;
  parentTitle?: string | null;
  existing?: WorkItem;
  initialDate?: string;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const queryClient = useQueryClient();
  const toast = useToast();
  const editing = Boolean(existing);
  const recurring = Boolean(editing && existing?.recurrenceSeriesId);
  const [scope, setScope] = useState<SeriesEditScope>("single");
  const futureScope = recurring && scope === "future";
  const allowObjectiveSelect = objectiveId == null && !editing;
  const allowRecurrence = !editing && parentId == null;
  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [ownerId, setOwnerId] = useState(existing?.ownerId ?? user?.id ?? "");
  const [objectiveChoice, setObjectiveChoice] = useState("");
  const [dueDate, setDueDate] = useState(dateInputValue(existing?.dueAt) || initialDate);
  const [allDay, setAllDay] = useState(existing?.allDay ?? true);
  const [dueTime, setDueTime] = useState(timeInputValue(existing?.dueAt) || "18:00");
  const [status, setStatus] = useState<WorkItemStatus>(existing?.status ?? "todo");
  const [reminders, setReminders] = useState<number[]>(existing?.reminderOffsetsMinutes ?? []);
  const [recurrence, setRecurrence] = useState<RecurrenceDraft>(initialRecurrenceDraft);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const detail = useQuery({
    queryKey: ["project-detail", currentProject?.id],
    queryFn: () => projectsApi.detail(currentProject!.id),
    enabled: Boolean(currentProject),
  });
  const seriesQuery = useQuery({
    queryKey: ["recurring-series", projectId, existing?.recurrenceSeriesId],
    queryFn: () => recurringSeriesApi.get(projectId!, existing!.recurrenceSeriesId!),
    enabled: Boolean(projectId && recurring),
  });
  const seriesLoading = futureScope && seriesQuery.isPending;
  const objectivesQuery = useQuery({
    queryKey: ["objectives", currentProject?.id],
    queryFn: () => objectivesApi.list(projectId!),
    enabled: Boolean(currentProject && allowObjectiveSelect),
  });
  const members = (detail.data?.members ?? []).filter((member) => member.userId !== null);
  const objectiveOptions = (objectivesQuery.data ?? []).filter((objective) =>
    ["on_track", "caution", "off_track"].includes(objective.status),
  );

  useEffect(() => {
    if (!existing || !recurring) return;
    if (scope === "future" && seriesQuery.data) {
      const series = seriesQuery.data;
      setTitle(series.title);
      setDescription(series.description ?? "");
      setOwnerId(series.ownerId ?? "");
      setReminders(series.reminderOffsetsMinutes);
      setAllDay(series.allDay);
      setDueDate(dateInputValue(series.dueAt));
      setDueTime(timeInputValue(series.dueAt) || "18:00");
    } else if (scope === "single") {
      setTitle(existing.title);
      setDescription(existing.description ?? "");
      setOwnerId(existing.ownerId ?? "");
      setReminders(existing.reminderOffsetsMinutes);
      setAllDay(existing.allDay);
      setDueDate(dateInputValue(existing.dueAt));
      setDueTime(timeInputValue(existing.dueAt) || "18:00");
    }
  }, [scope, seriesQuery.data, existing, recurring]);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    if (!title.trim()) return setError(t("work.dialog.titleRequired"));
    if (futureScope) {
      if (!existing?.recurrenceSeriesId) return;
      if (!projectId) return setError(t("objectives.checkin.error.projectRequired"));
      if (seriesQuery.isError) return setError(t("work.series.loadFailed"));
      if (!seriesQuery.data) return setError(t("work.series.loading"));
      if (!ownerId) return setError(t("work.series.ownerRequired"));
      setBusy(true);
      try {
        await recurringSeriesApi.update(projectId, existing.recurrenceSeriesId, {
          title: title.trim(),
          description: description.trim() || null,
          ownerId,
          reminderOffsetsMinutes: reminders,
        });
        if (existing.objectiveId != null) {
          await invalidateObjectiveViews(queryClient, projectId, existing.objectiveId);
        } else {
          await invalidateCalendarViews(queryClient, projectId);
        }
        await queryClient.invalidateQueries({
          queryKey: ["recurring-series", projectId, existing.recurrenceSeriesId],
        });
        toast.showToast(t("work.series.updated"));
        onSaved?.();
        onClose();
      } catch (cause) {
        setError(cause instanceof ApiError ? cause.message : t("work.series.updateFailed"));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!allDay && !dueTime) return setError(t("work.dialog.timeRequired"));
    let recurrenceInput: RecurrenceInput | null = null;
    if (allowRecurrence) {
      const built = recurrenceInputFromDraft(recurrence, dueDate);
      if (built.error) return setError(built.error);
      if (built.input) {
        recurrenceInput = {
          ...built.input,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        };
      }
    }
    if (recurrenceInput && !dueDate) return setError(t("work.dialog.dueDateRequired"));
    const dueAt = dueAtFromInputs(dueDate, dueTime, allDay);
    const reminderOffsetsMinutes = dueDate ? reminders : [];
    const chosenObjectiveId = existing
      ? existing.objectiveId
      : (objectiveId ?? (objectiveChoice ? Number(objectiveChoice) : null));
    if (!projectId) return setError(t("objectives.checkin.error.projectRequired"));
    setBusy(true);
    try {
      if (existing) {
        await workItemsApi.update(projectId, existing.id, {
          title: title.trim(),
          description: description.trim() || null,
          ownerId: ownerId || null,
          dueAt,
          allDay,
          status,
          reminderOffsetsMinutes,
        });
        toast.showToast(t("work.dialog.toast.updated"));
      } else if (objectiveId != null) {
        await objectivesApi.createWorkItem(projectId, objectiveId, {
          title: title.trim(),
          description: description.trim() || null,
          parentId: parentId ?? null,
          ownerId: ownerId || null,
          dueAt,
          allDay,
          reminderOffsetsMinutes,
          recurrence: recurrenceInput,
        });
        toast.showToast(
          recurrenceInput
            ? t("work.dialog.toast.recurringCreated")
            : parentTitle
              ? t("work.dialog.toast.subtaskAdded")
              : t("work.dialog.toast.taskAdded"),
        );
      } else {
        await workItemsApi.create(projectId, {
          title: title.trim(),
          description: description.trim() || null,
          parentId: null,
          objectiveId: chosenObjectiveId,
          ownerId: ownerId || null,
          dueAt,
          allDay,
          reminderOffsetsMinutes,
          recurrence: recurrenceInput,
        });
        toast.showToast(
          recurrenceInput
            ? t("work.dialog.toast.recurringCreated")
            : t("work.dialog.toast.taskCreated"),
        );
      }
      if (chosenObjectiveId != null) {
        await invalidateObjectiveViews(queryClient, projectId, chosenObjectiveId);
      } else {
        await invalidateCalendarViews(queryClient, projectId);
      }
      onSaved?.();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("work.dialog.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function stopSeries(): Promise<void> {
    if (!projectId || !existing?.recurrenceSeriesId) return;
    if (!window.confirm(t("work.series.stopConfirm"))) return;
    setBusy(true);
    setError(null);
    try {
      await recurringSeriesApi.stop(projectId, existing.recurrenceSeriesId);
      if (existing.objectiveId != null) {
        await invalidateObjectiveViews(queryClient, projectId, existing.objectiveId);
      } else {
        await invalidateCalendarViews(queryClient, projectId);
      }
      await queryClient.invalidateQueries({
        queryKey: ["recurring-series", projectId, existing.recurrenceSeriesId],
      });
      toast.showToast(t("work.series.stopped"));
      onSaved?.();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("work.series.stopFailed"));
    } finally {
      setBusy(false);
    }
  }

  const modalTitle = editing
    ? t("work.dialog.editTitle")
    : parentTitle
      ? t("work.dialog.addSubtaskTitle", { title: parentTitle })
      : t("work.dialog.createTitle");

  return (
    <Modal
      title={modalTitle}
      subtitle={editing ? t("work.dialog.editSubtitle") : t("work.dialog.createSubtitle")}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" type="button" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button
            className="btn btn--primary"
            type="submit"
            form="work-item-form"
            disabled={busy || (futureScope && seriesQuery.isPending)}
          >
            {busy
              ? t("common.saving")
              : editing
                ? t("common.saveChanges")
                : t("work.dialog.create")}
          </button>
        </>
      }
    >
      <form id="work-item-form" onSubmit={(event) => void submit(event)}>
        {error && <div className="form-error">{error}</div>}
        <label className="form-field">
          <span className="form-label">{t("work.dialog.fields.title")}</span>
          <input
            className="form-input"
            data-autofocus
            maxLength={200}
            placeholder={t("work.dialog.fields.titlePlaceholder")}
            value={title}
            disabled={seriesLoading}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="form-field">
          <span className="form-label">
            {t("work.dialog.fields.description")} <small>{t("common.optional")}</small>
          </span>
          <textarea
            className="form-textarea"
            rows={2}
            placeholder={t("work.dialog.fields.descriptionPlaceholder")}
            value={description}
            disabled={seriesLoading}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>

        <div className="form-row">
          {allowObjectiveSelect && (
            <label className="form-field">
              <span className="form-label">{t("work.dialog.fields.objective")}</span>
              <select
                className="form-select"
                value={objectiveChoice}
                onChange={(event) => setObjectiveChoice(event.target.value)}
              >
                <option value="">{t("work.dialog.fields.standalone")}</option>
                {objectiveOptions.map((objective) => (
                  <option key={objective.id} value={String(objective.id)}>
                    {objective.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <TaskOwnerField
            ownerId={ownerId}
            members={members}
            userId={user?.id}
            userEmail={user?.email}
            allowUnassigned={!futureScope}
            disabled={seriesLoading}
            onChange={setOwnerId}
          />
          {editing && !allowObjectiveSelect && (
            <label className="form-field">
              <span className="form-label">{t("work.dialog.fields.status")}</span>
              <select
                className="form-select"
                value={status}
                disabled={futureScope}
                onChange={(event) => setStatus(event.target.value as WorkItemStatus)}
              >
                {(Object.keys(WORK_STATUS) as WorkItemStatus[]).map((value) => (
                  <option key={value} value={value}>
                    {WORK_STATUS[value].label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <TaskScheduleFields
          dueDate={dueDate}
          dueTime={dueTime}
          allDay={allDay}
          disabled={futureScope}
          onDueDateChange={setDueDate}
          onDueTimeChange={setDueTime}
          onAllDayChange={setAllDay}
        />

        {editing && existing?.recurrenceSeriesId && (
          <RecurringSeriesEditor
            scope={scope}
            busy={busy}
            error={seriesQuery.isError}
            onScopeChange={setScope}
            onStop={() => void stopSeries()}
          />
        )}

        {allowRecurrence && (
          <RecurrenceSection draft={recurrence} dueDate={dueDate} onChange={setRecurrence} />
        )}

        <ReminderSection
          offsets={reminders}
          disabled={!dueDate || seriesLoading}
          onChange={setReminders}
        />
      </form>
    </Modal>
  );
}
