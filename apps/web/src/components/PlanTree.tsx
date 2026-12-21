import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { App, Button, Checkbox, Empty, Input, Popconfirm, Progress, Space, Tag, Typography } from "antd";
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CaretDownOutlined,
  CaretRightOutlined,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import type { PlanNode } from "@pdca/shared";
import { ApiError, api } from "../api/client";
import { invalidatePlanViews } from "../lib/cache";

interface PlanTreeProps {
  itemId: number;
  tree: PlanNode[];
  editable: boolean;
  goal: string | null;
  /** 点击整体完成标准行时回调（通常打开事项编辑弹窗） */
  onEditGoal?: () => void;
}

interface Editing {
  id: number;
  value: string;
}

interface Adding {
  parentId: number | null;
  value: string;
}

/** 行内标题：点击进入编辑，回车/失焦保存，Esc 取消。 */
function EditableTitle({
  node,
  strong,
  editing,
  onStart,
  onChange,
  onSave,
  onCancel,
}: {
  node: PlanNode;
  strong: boolean;
  editing: Editing | null;
  onStart: () => void;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const cancelled = useRef(false);
  if (editing !== null && editing.id === node.id) {
    return (
      <Input
        size="small"
        autoFocus
        aria-label="编辑标题"
        className="plan-row__input"
        value={editing.value}
        onChange={(event) => onChange(event.target.value)}
        onPressEnter={onSave}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            cancelled.current = true;
            onCancel();
          }
        }}
        onBlur={() => {
          if (cancelled.current) {
            cancelled.current = false;
            return;
          }
          onSave();
        }}
      />
    );
  }
  return (
    <Typography.Text
      strong={strong}
      delete={node.done}
      className="plan-row__title"
      onClick={onStart}
    >
      {node.title}
    </Typography.Text>
  );
}

/** 悬停才出现的行操作：上移/下移/编辑/删除。 */
function RowActs({
  canUp,
  canDown,
  label,
  onUp,
  onDown,
  onEdit,
  onDelete,
}: {
  canUp: boolean;
  canDown: boolean;
  label: string;
  onUp: () => void;
  onDown: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <Space size={0} className="plan-row__acts">
      <Button type="text" size="small" icon={<ArrowUpOutlined />} disabled={!canUp} onClick={onUp} aria-label={`上移${label}`} />
      <Button type="text" size="small" icon={<ArrowDownOutlined />} disabled={!canDown} onClick={onDown} aria-label={`下移${label}`} />
      <Button type="text" size="small" icon={<EditOutlined />} onClick={onEdit} aria-label={`编辑${label}`} />
      <Popconfirm title={`删除${label}？`} okText="删除" cancelText="取消" onConfirm={onDelete}>
        <Button type="text" size="small" danger icon={<DeleteOutlined />} aria-label={`删除${label}`} />
      </Popconfirm>
    </Space>
  );
}

/**
 * P：方案与节点分支树。节点=主标题（勾选态由子方案推导，点节点复选框=批量开关），
 * 方案=可勾选条目；所有写操作由后端同事务自动留痕到执行记录。
 */
export function PlanTree({ itemId, tree, editable, goal, onEditGoal }: PlanTreeProps) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [adding, setAdding] = useState<Adding | null>(null);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());

  const shared = {
    onSuccess: () => invalidatePlanViews(queryClient, itemId),
    onError: (error: unknown) => {
      void message.error(error instanceof ApiError ? error.message : "操作失败，请重试");
    },
  };
  const toggle = useMutation({
    mutationFn: (vars: { node: PlanNode; done: boolean }) =>
      api.updatePlanNode(itemId, vars.node.id, { done: vars.done }),
    ...shared,
  });
  const saveTitle = useMutation({
    mutationFn: (vars: { id: number; title: string }) =>
      api.updatePlanNode(itemId, vars.id, { title: vars.title }),
    ...shared,
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deletePlanNode(itemId, id),
    ...shared,
  });
  const move = useMutation({
    mutationFn: (vars: { parentId: number | null; orderedIds: number[] }) =>
      api.reorderPlanNodes(itemId, vars),
    ...shared,
  });
  const add = useMutation({
    mutationFn: (vars: { parentId: number | null; title: string }) =>
      api.createPlanNode(itemId, {
        kind: vars.parentId === null ? "node" : "plan",
        parentId: vars.parentId,
        title: vars.title,
      }),
    ...shared,
  });

  const busy =
    toggle.isPending || saveTitle.isPending || remove.isPending || move.isPending || add.isPending;
  const plans = tree.flatMap((node) => node.children ?? []);
  const doneCount = plans.filter((plan) => plan.done).length;

  function startEdit(node: PlanNode): void {
    if (editable && !busy) setEditing({ id: node.id, value: node.title });
  }

  function commitEdit(node: PlanNode): void {
    const value = editing?.value.trim() ?? "";
    setEditing(null);
    if (value.length > 0 && value !== node.title) saveTitle.mutate({ id: node.id, title: value });
  }

  function commitAdd(): void {
    const value = adding?.value.trim() ?? "";
    const parentId = adding?.parentId ?? null;
    setAdding(null);
    if (value.length > 0) add.mutate({ parentId, title: value });
  }

  function swap(list: PlanNode[], index: number, delta: number, parentId: number | null): void {
    const orderedIds = list.map((row) => row.id);
    const target = index + delta;
    [orderedIds[index], orderedIds[target]] = [orderedIds[target]!, orderedIds[index]!];
    move.mutate({ parentId, orderedIds });
  }

  function toggleCollapse(id: number): void {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const addInput = (parentId: number | null) => (
    <Input
      size="small"
      autoFocus
      aria-label={parentId === null ? "新节点标题" : "新方案标题"}
      className="plan-row__input"
      placeholder={parentId === null ? "节点标题，回车创建" : "方案内容，回车创建"}
      value={adding?.value ?? ""}
      onChange={(event) => setAdding({ parentId, value: event.target.value })}
      onPressEnter={commitAdd}
      onKeyDown={(event) => {
        if (event.key === "Escape") setAdding(null);
      }}
      onBlur={commitAdd}
    />
  );

  return (
    <div className="plan-tree">
      {goal && (
        <div
          className={`plan-tree__goal${onEditGoal ? " plan-tree__goal--editable" : ""}`}
          onClick={onEditGoal}
          title={onEditGoal ? "点击编辑整体完成标准" : undefined}
        >
          <b>整体完成标准：</b>
          {goal}
          {onEditGoal && <EditOutlined className="plan-tree__goal-edit" aria-label="编辑整体完成标准" />}
        </div>
      )}
      {plans.length > 0 && (
        <div className="plan-tree__progress">
          <Progress
            percent={Math.round((doneCount / plans.length) * 100)}
            size="small"
            showInfo={false}
            strokeColor="var(--ui-primary)"
          />
          <Typography.Text type="secondary" className="plan-tree__progress-text">
            方案进度 {doneCount} / {plans.length}
          </Typography.Text>
        </div>
      )}

      {tree.length === 0 && (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={editable ? "还没有节点，把「怎么达成」拆成节点与方案" : "该事项没有方案与节点"}
        >
          {editable && goal && (
            <Button size="small" onClick={() => add.mutate({ parentId: null, title: goal })}>
              把预期结果转为第一个节点
            </Button>
          )}
        </Empty>
      )}

      {tree.map((node, nodeIndex) => {
        const children = node.children ?? [];
        const childDone = children.filter((child) => child.done).length;
        const isCollapsed = collapsed.has(node.id);
        return (
          <div className="plan-node" key={node.id}>
            <div className="plan-node__head">
              <Button
                type="text"
                size="small"
                className="plan-node__caret"
                icon={isCollapsed ? <CaretRightOutlined /> : <CaretDownOutlined />}
                onClick={() => toggleCollapse(node.id)}
                aria-label={isCollapsed ? "展开节点" : "折叠节点"}
              />
              <EditableTitle
                node={node}
                strong
                editing={editing}
                onStart={() => startEdit(node)}
                onChange={(value) => setEditing({ id: node.id, value })}
                onSave={() => commitEdit(node)}
                onCancel={() => setEditing(null)}
              />
              <Tag bordered={false} className="plan-node__count">
                {childDone}/{children.length}
              </Tag>
              {editable && (
                <RowActs
                  label="节点"
                  canUp={nodeIndex > 0}
                  canDown={nodeIndex < tree.length - 1}
                  onUp={() => swap(tree, nodeIndex, -1, null)}
                  onDown={() => swap(tree, nodeIndex, 1, null)}
                  onEdit={() => startEdit(node)}
                  onDelete={() => remove.mutate(node.id)}
                />
              )}
              <Checkbox
                checked={node.done}
                disabled={!editable || busy || children.length === 0}
                onChange={(event) => toggle.mutate({ node, done: event.target.checked })}
                aria-label={`完成节点 ${node.title}`}
              />
            </div>

            {!isCollapsed && (
              <div className="plan-node__children">
                {children.map((plan, planIndex) => (
                  <div className="plan-row" key={plan.id}>
                    <EditableTitle
                      node={plan}
                      strong={false}
                      editing={editing}
                      onStart={() => startEdit(plan)}
                      onChange={(value) => setEditing({ id: plan.id, value })}
                      onSave={() => commitEdit(plan)}
                      onCancel={() => setEditing(null)}
                    />
                    {editable && (
                      <RowActs
                        label="方案"
                        canUp={planIndex > 0}
                        canDown={planIndex < children.length - 1}
                        onUp={() => swap(children, planIndex, -1, node.id)}
                        onDown={() => swap(children, planIndex, 1, node.id)}
                        onEdit={() => startEdit(plan)}
                        onDelete={() => remove.mutate(plan.id)}
                      />
                    )}
                    <Checkbox
                      checked={plan.done}
                      disabled={!editable || busy}
                      onChange={(event) => toggle.mutate({ node: plan, done: event.target.checked })}
                      aria-label={`完成方案 ${plan.title}`}
                    />
                    {plan.doneAt !== null && (
                      <Typography.Text type="secondary" className="plan-row__date">
                        {dayjs(plan.doneAt).format("MM-DD")}
                      </Typography.Text>
                    )}
                  </div>
                ))}
                {editable &&
                  (adding?.parentId === node.id ? (
                    addInput(node.id)
                  ) : (
                    <Button
                      type="text"
                      size="small"
                      className="plan-add"
                      icon={<PlusOutlined />}
                      onClick={() => setAdding({ parentId: node.id, value: "" })}
                    >
                      添加方案
                    </Button>
                  ))}
              </div>
            )}
          </div>
        );
      })}

      {editable &&
        (adding?.parentId === null ? (
          addInput(null)
        ) : (
          <Button
            type="text"
            size="small"
            className="plan-add plan-add--node"
            icon={<PlusOutlined />}
            onClick={() => setAdding({ parentId: null, value: "" })}
          >
            添加节点
          </Button>
        ))}
    </div>
  );
}
