import { describe, expect, it } from "vitest";
import type { WorkItem } from "@pdca/shared";
import { buildWorkItemTree, toWorkItem } from "./dto.js";

function item(id: number, parentId: number | null, position: number, title: string): WorkItem {
  return {
    id,
    objectiveId: 1,
    parentId,
    title,
    description: null,
    status: "todo",
    ownerId: null,
    owner: null,
    dueAt: null,
    allDay: true,
    reminderOffsetsMinutes: [],
    recurrenceSeriesId: null,
    occurrenceAt: null,
    position,
    originCheckInId: null,
    completedAt: null,
    createdBy: null,
    updatedBy: null,
    createdAt: 0,
    updatedAt: 0,
  };
}

describe("WorkItem tree assembly", () => {
  it("按 position 组装任意深度的父子任务", () => {
    const tree = buildWorkItemTree([
      item(3, 2, 1, "孙任务"),
      item(2, 1, 2, "子任务 B"),
      item(1, null, 2, "根任务 B"),
      item(4, null, 1, "根任务 A"),
      item(5, 1, 1, "子任务 A"),
    ]);
    expect(tree.map((node) => node.title)).toEqual(["根任务 A", "根任务 B"]);
    const rootB = tree[1]!;
    expect(rootB.children.map((node) => node.title)).toEqual(["子任务 A", "子任务 B"]);
    expect(rootB.children[1]!.children.map((node) => node.title)).toEqual(["孙任务"]);
  });

  it("不会把孤儿任务偷偷挂到别的任务下", () => {
    expect(buildWorkItemTree([item(1, 999, 1, "孤儿")])).toEqual([]);
  });

  it("把数据库时间映射成 API 毫秒时间戳", () => {
    const row = {
      ...item(7, null, 2, "数据库行"),
      projectId: "p",
      ownerId: "u",
      dueAt: new Date(5000),
      completedAt: new Date(6000),
      createdBy: "u",
      updatedBy: "u",
      createdAt: new Date(7000),
      updatedAt: new Date(8000),
    };
    const dto = toWorkItem(row as unknown as Parameters<typeof toWorkItem>[0], null);
    expect(dto).toMatchObject({
      id: 7,
      owner: null,
      dueAt: 5000,
      completedAt: 6000,
      createdAt: 7000,
      updatedAt: 8000,
    });
  });
});
