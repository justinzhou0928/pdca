import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { WorkItem, WorkItemStatus } from "@pdca/shared";
import { ApiError, objectivesApi, projectsApi, workItemsApi } from "../../api/client";
import { invalidateObjectiveViews } from "../../lib/cache";
import { dateInputValue, endOfDayFromDateInput, WORK_STATUS } from "../../lib/format";
import { useAuth } from "../../lib/auth";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Modal } from "../../lib/ui";

export function WorkItemDialog({
  objectiveId,
  parentId = null,
  parentTitle,
  existing,
  onClose,
  onSaved,
}: {
  objectiveId: number;
  parentId?: number | null;
  parentTitle?: string | null;
  existing?: WorkItem;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { user } = useAuth();
  const { currentProject } = useProject();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [ownerId, setOwnerId] = useState(existing?.ownerId ?? user?.id ?? "");
  const [dueDate, setDueDate] = useState(dateInputValue(existing?.dueAt));
  const [status, setStatus] = useState<WorkItemStatus>(existing?.status ?? "todo");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const editing = Boolean(existing);

  const detail = useQuery({
    queryKey: ["project-detail", currentProject?.id],
    queryFn: () => projectsApi.detail(currentProject!.id),
    enabled: Boolean(currentProject),
  });
  const members = (detail.data?.members ?? []).filter((member) => member.userId !== null);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    if (!title.trim()) return setError("任务标题不能为空");
    const dueAt = endOfDayFromDateInput(dueDate);
    setBusy(true);
    try {
      if (existing) {
        await workItemsApi.update(existing.id, {
          title: title.trim(),
          description: description.trim() || null,
          ownerId: ownerId || null,
          dueAt,
          status,
        });
        toast.showToast("任务已更新");
      } else {
        await objectivesApi.createWorkItem(objectiveId, {
          title: title.trim(),
          description: description.trim() || null,
          parentId: parentId ?? null,
          ownerId: ownerId || null,
          dueAt,
        });
        toast.showToast("任务已添加");
      }
      if (currentProject) invalidateObjectiveViews(queryClient, currentProject.id, objectiveId);
      onSaved?.();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "保存失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={editing ? "编辑任务" : parentTitle ? `在「${parentTitle}」下添加子任务` : "添加任务"}
      subtitle={editing ? "任务状态、负责人和截止时间都可以随时调整。" : "任务可以是目标下的一级任务，也可以继续拆成子任务。"}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" type="button" onClick={onClose}>取消</button>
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
          <input className="form-input" autoFocus maxLength={200} placeholder="具体要做什么？" value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="form-field">
          <span className="form-label">描述 <small>可选</small></span>
          <textarea className="form-textarea" rows={2} placeholder="补充范围、做法或交付物" value={description} onChange={(event) => setDescription(event.target.value)} />
        </label>
        <div className="form-row">
          <label className="form-field">
            <span className="form-label">负责人</span>
            <select className="form-select" value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
              <option value="">未分配</option>
              {members.map((member) => (
                <option key={member.id} value={member.userId ?? ""}>{member.email}</option>
              ))}
              {ownerId && !members.some((member) => member.userId === ownerId) && (
                <option value={ownerId}>{ownerId === user?.id ? user.email : ownerId}</option>
              )}
            </select>
          </label>
          <label className="form-field">
            <span className="form-label">截止日期 <small>可选</small></span>
            <input className="form-input" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          </label>
        </div>
        {editing && (
          <label className="form-field" style={{ maxWidth: 180 }}>
            <span className="form-label">状态</span>
            <select className="form-select" value={status} onChange={(event) => setStatus(event.target.value as WorkItemStatus)}>
              {(Object.keys(WORK_STATUS) as WorkItemStatus[]).map((value) => (
                <option key={value} value={value}>{WORK_STATUS[value].label}</option>
              ))}
            </select>
          </label>
        )}
      </form>
    </Modal>
  );
}
