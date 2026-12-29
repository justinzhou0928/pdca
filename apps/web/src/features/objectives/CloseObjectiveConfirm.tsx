import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { useTranslation } from "react-i18next";
import type { CheckInDecision, ObjectiveSummary } from "@pdca/shared";
import { Icon } from "../../lib/ui";

/** Explicit consequence preview before a check-in closes an objective. */
export function CloseObjectiveConfirm({
  objective,
  decision,
  busy,
  open,
  onOpenChange,
  onConfirm,
}: {
  objective: ObjectiveSummary;
  decision: Extract<CheckInDecision, "complete" | "stop">;
  busy: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const openTasks = Math.max(0, objective.workCounts.total - objective.workCounts.done);
  const series = objective.activeSeriesCount;

  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="modal-overlay">
          <AlertDialog.Content className="modal-card modal-card--small close-confirm">
            <header className="modal-header">
              <div>
                <span className="eyebrow">{t("objectives.checkin.title")}</span>
                <AlertDialog.Title asChild>
                  <h2>
                    {decision === "complete"
                      ? t("objectives.closeConfirm.titleComplete")
                      : t("objectives.closeConfirm.titleStop")}
                  </h2>
                </AlertDialog.Title>
                <AlertDialog.Description asChild>
                  <p>{t("objectives.closeConfirm.description")}</p>
                </AlertDialog.Description>
              </div>
            </header>
            <div className="modal-body">
              <div className="close-confirm__objective">
                <Icon name="target" />
                <strong>{objective.title}</strong>
              </div>
              <ul className="close-confirm__impact">
                <li>
                  {openTasks > 0
                    ? t("objectives.closeConfirm.openTasks", { count: openTasks })
                    : t("objectives.closeConfirm.noneOpen")}
                </li>
                <li>
                  {series > 0
                    ? t("objectives.closeConfirm.series", { count: series })
                    : t("objectives.closeConfirm.noneSeries")}
                </li>
              </ul>
              {series > 0 && <p className="form-hint">{t("objectives.closeConfirm.reopenNote")}</p>}
            </div>
            <footer className="modal-footer">
              <AlertDialog.Cancel asChild>
                <button className="btn btn--ghost" type="button" disabled={busy}>
                  {t("objectives.closeConfirm.cancel")}
                </button>
              </AlertDialog.Cancel>
              <button
                className="btn btn--solid-danger"
                type="button"
                disabled={busy}
                onClick={onConfirm}
              >
                {busy
                  ? t("objectives.closeConfirm.confirming")
                  : decision === "complete"
                    ? t("objectives.closeConfirm.confirmComplete")
                    : t("objectives.closeConfirm.confirmStop")}
              </button>
            </footer>
          </AlertDialog.Content>
        </AlertDialog.Overlay>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
