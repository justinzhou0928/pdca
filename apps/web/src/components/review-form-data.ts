import type { ReviewOutcome } from "@pdca/shared";

export interface TaskRow {
  key: number;
  title: string;
  goal: string;
}

let rowSeed = 0;

export function newTaskRow(title = "", goal = ""): TaskRow {
  rowSeed += 1;
  return { key: rowSeed, title, goal };
}

export const OUTCOME_OPTIONS: Array<{ value: ReviewOutcome; label: string }> = [
  { value: "carryOver", label: "安排下一轮" },
  { value: "continue", label: "继续当前事项" },
  { value: "abandon", label: "放弃并归档" },
];