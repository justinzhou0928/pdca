import { useLayoutEffect, useRef, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import type { Actor, CheckInStatus, ObjectiveStatus, WorkItemStatus } from "@pdca/shared";
import { useTranslation } from "react-i18next";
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

export function Avatar({
  actor,
  size = "",
}: {
  actor: Actor | null | undefined;
  size?: "" | "sm";
}) {
  const { t } = useTranslation();
  const name = actor?.name?.trim() || t("common.unassigned");
  const tone = toneFor(actor?.id ?? name);
  return (
    <span
      className={`avatar avatar--${tone}${size === "sm" ? " avatar--xs" : ""}`}
      title={actor?.email ?? t("common.unassigned")}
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
  const { t } = useTranslation();
  return (
    <select
      className={`task-status-select task-status-select--${value}`}
      aria-label={t("common.taskStatus")}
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
      <span
        className={`progress-fill ${tone}`}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function Loading() {
  const { t } = useTranslation();
  return <div className="page-loading">{t("common.loading")}</div>;
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="page-error">
      <span>{message}</span>
      {onRetry && (
        <button className="btn btn--small" type="button" onClick={onRetry}>
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}

function focusInitialWithin(event: Event, container: HTMLElement | null): void {
  event.preventDefault();
  if (!container) return;
  const preferred = container.querySelector<HTMLElement>("[data-autofocus]");
  if (preferred) {
    preferred.focus();
    return;
  }
  const fallback = container.querySelector<HTMLElement>(
    'a[href], button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  );
  (fallback ?? container).focus();
}

function useReturnFocusTarget() {
  const targetRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) targetRef.current = active;
  }, []);
  return targetRef;
}

function restoreFocusAfterClose(event: Event, targetRef: { current: HTMLElement | null }): void {
  event.preventDefault();
  const target = targetRef.current;
  if (target?.isConnected) target.focus();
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
  const { t } = useTranslation();
  const contentRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useReturnFocusTarget();

  return (
    <Dialog.Root
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: backdrop click-outside is paired with Radix focus/Escape handling */}
        <div
          className="modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <Dialog.Content
            ref={contentRef}
            className={`modal-card${wide ? " modal-card--wide" : ""}${small ? " modal-card--small" : ""}`}
            aria-modal="true"
            onOpenAutoFocus={(event) => focusInitialWithin(event, contentRef.current)}
            onCloseAutoFocus={(event) => restoreFocusAfterClose(event, returnFocusRef)}
          >
            <header className="modal-header">
              <div>
                <Dialog.Title asChild>
                  <h2>{title}</h2>
                </Dialog.Title>
                {subtitle && (
                  <Dialog.Description asChild>
                    <p>{subtitle}</p>
                  </Dialog.Description>
                )}
              </div>
              <Dialog.Close asChild>
                <button className="modal-close" type="button" aria-label={t("common.close")}>
                  <Icon name="x" />
                </button>
              </Dialog.Close>
            </header>
            <div className="modal-body">{children}</div>
            {footer && <footer className="modal-footer">{footer}</footer>}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** 统一右侧抽屉容器：Radix 负责焦点陷阱、Escape、滚动锁定与返回焦点。 */
export function Drawer({
  onClose,
  titleId,
  children,
  className = "drawer",
  overlayClassName = "drawer-overlay",
}: {
  onClose: () => void;
  titleId: string;
  children: ReactNode;
  className?: string;
  overlayClassName?: string;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useReturnFocusTarget();

  return (
    <Dialog.Root
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: backdrop click-outside is paired with Radix focus/Escape handling */}
        <div
          className={overlayClassName}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <Dialog.Content
            ref={contentRef}
            className={className}
            aria-modal="true"
            aria-labelledby={titleId}
            onOpenAutoFocus={(event) => focusInitialWithin(event, contentRef.current)}
            onCloseAutoFocus={(event) => restoreFocusAfterClose(event, returnFocusRef)}
          >
            {children}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
