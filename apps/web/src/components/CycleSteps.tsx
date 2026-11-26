import type { ReactElement } from "react";

/**
 * 单个任务的戴明环进度：P 计划 → D 执行 → C 检查 → A 改进。
 * 当前步点亮，已走过的步打勾，未到的步置灰。详情页顶部用它定位"这任务转到哪了"。
 */
const STEPS = [
  { letter: "P", label: "计划" },
  { letter: "D", label: "执行" },
  { letter: "C", label: "检查" },
  { letter: "A", label: "改进" },
] as const;

export function CycleSteps({ current }: { current: number }): ReactElement {
  return (
    <ol className="cycle-steps" aria-label="任务循环进度">
      {STEPS.map((step, index) => {
        const state =
          index === current ? "on" : index < current ? "done" : "todo";
        return (
          <li key={step.letter} className={`cycle-step cycle-step--${state}`}>
            <span className="cycle-step__letter" aria-hidden="true">
              {state === "done" ? "✓" : step.letter}
            </span>
            <span className="cycle-step__label">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
