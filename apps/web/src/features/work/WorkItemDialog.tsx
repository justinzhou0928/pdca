import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { RecurrenceInput, WorkItem, WorkItemStatus } from "@pdca/shared";
import { ApiError, objectivesApi, projectsApi, workItemsApi } from "../../api/client";
import { invalidateCalendarViews, invalidateObjectiveViews } from "../../lib/cache";
import { dateInputValue, dueAtFromInputs, timeInputValue, WORK_STATUS } from "../../lib/format";
import { useAuth } from "../../lib/auth";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Icon, Modal } from "../../lib/ui";
import {
  initialRecurrenceDraft,
  recurrenceInputFromDraft,
  RecurrenceSection,
  type RecurrenceDraft,
} from "./RecurrenceSection";
import { ReminderSection } from "./ReminderSection";

/**
 * Unified create/edit task dialog. Creating from Today/tasks can pick an objective,
 * set a recurring rule and choose in-app reminders; subtasks and edits stay single-instance.
 */
export function WorkItemDialog({
  objectiveId,
  parentId = null,
  parentTitle,
  existing,
  onClose,
  onSaved,
}: {
  objectiveId?: number | null;
  parentId?: number | null;
  parentTitle?: string | null;
  existing?: WorkItem;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { user } = useAuth();
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const queryClient = useQueryClient();
  const toast = useToast();
  const editing = Boolean(existing);
  const allowObjectiveSelect = objectiveId == null && !editing;
  const allowRecurrence = !editing && parentId == null;
  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [ownerId, setOwnerId] = useState(existing?.ownerId ?? user?.id ?? "");
  const [objectiveChoice, setObjectiveChoice] = useState("");
  const [dueDate, setDueDate] = useState(dateInputValue(existing?.dueAt));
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
  const objectivesQuery = useQuery({
    queryKey: ["objectives", currentProject?.id],
    queryFn: () => objectivesApi.list(projectId!),
    enabled: Boolean(currentProject && allowObjectiveSelect),
  });
  const members = (detail.data?.members ?? []).filter((member) => member.userId !== null);
  const objectiveOptions = (objectivesQuery.data ?? []).filter((objective) =>
    ["on_track", "caution", "off_track"].includes(objective.status),
  );

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    if (!title.trim()) return setError("任务标题不能为空");
    if (!allDay && !dueTime) return setError("请选择截止时间");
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
    if (recurrenceInput && !dueDate) return setError("重复任务需要先设置截止日期");
    const dueAt = dueAtFromInputs(dueDate, dueTime, allDay);
    const reminderOffsetsMinutes = dueDate ? reminders : [];
    const chosenObjectiveId = existing
      ? existing.objectiveId
      : (objectiveId ?? (objectiveChoice ? Number(objectiveChoice) : null));
    if (!projectId) return setError("请选择项目");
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
        toast.showToast("任务已更新");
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
          recurrenceInput ? "定期任务已创建" : parentTitle ? "子任务已添加" : "任务已添加",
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
        toast.showToast(recurrenceInput ? "定期任务已创建" : "任务已创建");
      }
      if (chosenObjectiveId != null) {
        await invalidateObjectiveViews(queryClient, projectId, chosenObjectiveId);
      } else {
        await invalidateCalendarViews(queryClient, projectId);
      }
      onSaved?.();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "保存失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  const modalTitle = editing
    ? "编辑任务"
    : parentTitle
      ? `在「${parentTitle}」下添加子任务`
      : "新建任务";

  return (
    <Modal
      title={modalTitle}
      subtitle={
        editing
          ? "任务状态、负责人、截止时间和提醒都可以随时调整。"
          : "一个入口完成普通任务、定期任务与提醒；提醒只在界面内显示。"
      }
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" type="button" onClick={onClose}>
            取消
          </button>
          <button className="btn btn--primary" type="submit" form="work-item-form" disabled={busy}>
            {busy ? "保存中…" : editing ? "保存更改" : "创建任务"}
          </button>
        </>
      }
    >
      <form id="work-item-form" onSubmit={(event) => void submit(event)}>
        {error && <div className="form-error">{error}</div>}
        <label className="form-field">
          <span className="form-label">任务标题</span>
          <input
            className="form-input"
            data-autofocus
            maxLength={200}
            placeholder="具体要做什么？"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="form-field">
          <span className="form-label">
            描述 <small>可选</small>
          </span>
          <textarea
            className="form-textarea"
            rows={2}
            placeholder="补充范围、做法或交付物"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>

        <div className="form-row">
          {allowObjectiveSelect && (
            <label className="form-field">
              <span className="form-label">所属目标</span>
              <select
                className="form-select"
                value={objectiveChoice}
                onChange={(event) => setObjectiveChoice(event.target.value)}
              >
                <option value="">独立任务</option>
                {objectiveOptions.map((objective) => (
                  <option key={objective.id} value={String(objective.id)}>
                    {objective.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="form-field">
            <span className="form-label">负责人</span>
            <select
              className="form-select"
              value={ownerId}
              onChange={(event) => setOwnerId(event.target.value)}
            >
              <option value="">未分配</option>
              {members.map((member) => (
                <option key={member.id} value={member.userId ?? ""}>
                  {member.email}
                </option>
              ))}
              {ownerId && !members.some((member) => member.userId === ownerId) && (
                <option value={ownerId}>{ownerId === user?.id ? user?.email : ownerId}</option>
              )}
            </select>
          </label>
          {editing && !allowObjectiveSelect && (
            <label className="form-field">
              <span className="form-label">状态</span>
              <select
                className="form-select"
                value={status}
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

        <div className="form-row">
          <label className="form-field">
            <span className="form-label">
              截止日期 <small>可选</small>
            </span>
            <input
              className="form-input"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </label>
          <div className="form-field">
            <span className="form-label">截止时间</span>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <fieldset className="cal-seg cal-seg--small" aria-label="截止时间类型">
                <button
                  type="button"
                  aria-pressed={allDay}
                  className={allDay ? "is-active" : ""}
                  onClick={() => setAllDay(true)}
                >
                  全天
                </button>
                <button
                  type="button"
                  aria-pressed={!allDay}
                  className={!allDay ? "is-active" : ""}
                  onClick={() => setAllDay(false)}
                >
                  具体时间
                </button>
              </fieldset>
              {!allDay && (
                <input
                  className="form-input"
                  style={{ width: 104 }}
                  type="time"
                  aria-label="截止时刻"
                  value={dueTime}
                  onChange={(event) => setDueTime(event.target.value)}
                />
              )}
            </div>
            <p className="form-hint">
              {dueDate
                ? allDay
                  ? "全天任务在当天 23:59 截止"
                  : "按具体时刻截止"
                : "设置日期后生效"}
            </p>
          </div>
        </div>

        {editing && existing?.recurrenceSeriesId && (
          <div className="cal-repeat-note">
            <Icon name="repeat" />
            这是定期任务的一次实例。保存只修改当前这一次，其他日期的实例保持不变。
          </div>
        )}

        {allowRecurrence && (
          <RecurrenceSection draft={recurrence} dueDate={dueDate} onChange={setRecurrence} />
        )}

        <ReminderSection offsets={reminders} disabled={!dueDate} onChange={setReminders} />
      </form>
    </Modal>
  );
}
