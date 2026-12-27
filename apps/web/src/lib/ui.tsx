import { useEffect, type MouseEvent, type ReactNode } from "react";
import type { Actor, CheckInStatus, ObjectiveStatus, WorkItemStatus } from "@pdca/shared";
import { CHECK_STATUS, OBJECTIVE_STATUS, WORK_STATUS } from "./format";

export function Icon({ name, className = "" }: { name: string; className?: string }) {
  return (
    <svg className={`icon ${className}`} aria-hidden="true">
      <use href={`#i-${name}`} />
    </svg>
  );
}

const AVATAR_TONES = ["indigo", "teal", "amber", "rose", "blue", "slate"];

function toneFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length]!;
}

export function Avatar({ actor, size = "" }: { actor: Actor | null | undefined; size?: "" | "sm" }) {
  const name = actor?.name?.trim() || "未分配";
  const tone = toneFor(actor?.id ?? name);
  return (
    <span
      className={`avatar avatar--${tone}${size === "sm" ? " avatar--xs" : ""}`}
      title={actor?.email ?? "未分配负责人"}
    >
      {name.slice(0, 1)}
    </span>
  );
}

export function StatusPill({ status }: { status: ObjectiveStatus }) {
  const meta = OBJECTIVE_STATUS[status] ?? OBJECTIVE_STATUS.on_track;
  return <span className={`status-pill tone-${meta.tone}`}>{meta.label}</span>;
}

export function CheckStatusPill({ status }: { status: CheckInStatus }) {
  const meta = CHECK_STATUS[status] ?? CHECK_STATUS.on_track;
  return <span className={`status-pill tone-${meta.tone}`}>{meta.label}</span>;
}

export function WorkStatusSelect({
  value,
  onChange,
  disabled = false,
}: {
  value: WorkItemStatus;
  onChange: (value: WorkItemStatus) => void;
  disabled?: boolean;
}) {
  return (
    <select
      className={`task-status-select task-status-select--${value}`}
      aria-label="任务状态"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as WorkItemStatus)}
      onClick={(event) => event.stopPropagation()}
    >
      {(Object.keys(WORK_STATUS) as WorkItemStatus[]).map((status) => (
        <option key={status} value={status}>
          {WORK_STATUS[status].label}
        </option>
      ))}
    </select>
  );
}

export function ProgressBar({
  value,
  tone = "",
  className = "",
}: {
  value: number;
  tone?: "" | "tone-fill-green" | "tone-fill-amber";
  className?: string;
}) {
  return (
    <div className={`progress-track ${className}`}>
      <span className={`progress-fill ${tone}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Loading() {
  return <div className="page-loading">正在载入…</div>;
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="page-error">
      <span>{message}</span>
      {onRetry && (
        <button className="btn btn--small" type="button" onClick={onRetry}>
          重试
        </button>
      )}
    </div>
  );
}

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide = false,
  small = false,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  small?: boolean;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const stop = (event: MouseEvent) => event.stopPropagation();
  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`modal-card${wide ? " modal-card--wide" : ""}${small ? " modal-card--small" : ""}`}
        role="dialog"
        aria-modal="true"
        onMouseDown={stop}
      >
        <header className="modal-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="modal-close" type="button" aria-label="关闭" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </section>
    </div>
  );
}
