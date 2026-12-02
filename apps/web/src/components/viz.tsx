import type { ReactNode } from "react";

/** 仪表盘用的轻量可视化组件：纯 SVG/CSS，无第三方图表依赖。 */

export type StatTone = "default" | "alert" | "ok" | "info" | "warn";

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
  ratio,
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: StatTone;
  ratio?: number;
  icon?: ReactNode;
}) {
  const pct = ratio === undefined ? null : Math.max(0, Math.min(1, ratio));
  return (
    <div className={`stat stat--${tone}`}>
      <div className="stat__label">
        {icon && <span className="stat__icon">{icon}</span>}
        {label}
      </div>
      <div className="stat__value">{value}</div>
      {pct !== null ? (
        <div className="stat__track" aria-hidden="true">
          <span className="stat__fill" style={{ width: `${pct * 100}%` }} />
        </div>
      ) : (
        <div className="stat__track stat__track--ghost" aria-hidden="true" />
      )}
      {hint && <div className="stat__hint">{hint}</div>}
    </div>
  );
}

export function Donut({
  percent,
  label,
  sublabel,
  size = 116,
  color = "var(--accent)",
}: {
  percent: number;
  label: string;
  sublabel?: string;
  size?: number;
  color?: string;
}) {
  const safe = Math.max(0, Math.min(100, percent));
  const stroke = 10;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - safe / 100);

  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label} ${safe}%`}>
        <circle
          className="donut__track"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
        />
        <circle
          className="donut__value"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          stroke={color}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="donut__center">
        <strong>{safe}%</strong>
        <span>{sublabel ?? label}</span>
      </div>
    </div>
  );
}

export function BarList({
  items,
}: {
  items: Array<{ label: string; value: number; color: string; suffix?: string }>;
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ul className="barlist">
      {items.map((item) => (
        <li key={item.label} className="barlist__item">
          <span className="barlist__label">
            <i style={{ background: item.color }} aria-hidden="true" />
            {item.label}
          </span>
          <span className="barlist__track" aria-hidden="true">
            <span
              className="barlist__fill"
              style={{ width: `${(item.value / max) * 100}%`, background: item.color }}
            />
          </span>
          <span className="barlist__value">
            {item.value}
            {item.suffix ?? ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ColumnChart({
  items,
  height = 96,
}: {
  items: Array<{ label: string; value: number; color?: string; active?: boolean }>;
  height?: number;
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <div className="columns" style={{ height }}>
      {items.map((item) => (
        <div key={item.label} className="columns__col">
          <span className="columns__value">{item.value}</span>
          <span
            className={item.active ? "columns__bar columns__bar--on" : "columns__bar"}
            style={{
              height: `${Math.max(4, (item.value / max) * (height - 42))}px`,
              background: item.color,
            }}
            title={`${item.label} ${item.value}`}
          />
          <span className="columns__label">{item.label}</span>
        </div>
      ))}
    </div>
  );
}
