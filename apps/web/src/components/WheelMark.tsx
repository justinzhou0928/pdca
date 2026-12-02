import type { ReactElement } from "react";

/** 戴明环标志：四段弧对应 P/D/C/A，当前阶段高亮；纯内联 SVG。 */
const STAGES = ["P", "D", "C", "A"] as const;

export function WheelMark({
  active,
  size = 44,
}: {
  active: number;
  size?: number;
}): ReactElement {
  return (
    <svg
      // key 随阶段变化重建 SVG，重启 quarter-turn 入场动画：环在阶段切换时“拨动”一下
      key={active}
      className="wheel"
      width={size}
      height={size}
      viewBox="0 0 44 44"
      role="img"
      aria-label="戴明环"
    >
      {STAGES.map((letter, index) => (
        <circle
          key={letter}
          className={`wheel-arc wheel-arc--${index}${index === active ? " wheel-arc--on" : ""}`}
          cx="22"
          cy="22"
          r="17"
          pathLength={100}
          strokeDasharray="21.5 78.5"
          strokeDashoffset={-index * 25}
          strokeLinecap="round"
          transform="rotate(276 22 22)"
        />
      ))}
    </svg>
  );
}
