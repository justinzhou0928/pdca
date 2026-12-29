import { useTranslation } from "react-i18next";
import { Icon } from "../../lib/ui";

export type SeriesEditScope = "single" | "future";

/** Edit-scope, stopping, and loading/error affordances for a recurring task. */
export function RecurringSeriesEditor({
  scope,
  busy,
  error,
  onScopeChange,
  onStop,
}: {
  scope: SeriesEditScope;
  busy: boolean;
  error: boolean;
  onScopeChange: (scope: SeriesEditScope) => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div className="cal-repeat-note">
        <Icon name="repeat" />
        {t("work.dialog.fields.instanceNote")}
      </div>
      <RecurringSeriesScope
        scope={scope}
        busy={busy}
        onScopeChange={onScopeChange}
        onStop={onStop}
      />
      {error && <div className="form-error">{t("work.series.loadFailed")}</div>}
    </>
  );
}

/** Choose whether a recurring-instance edit affects one occurrence or all future ones. */
export function RecurringSeriesScope({
  scope,
  busy,
  onScopeChange,
  onStop,
}: {
  scope: SeriesEditScope;
  busy: boolean;
  onScopeChange: (scope: SeriesEditScope) => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="form-section series-scope">
      <div className="form-section__title">
        <strong>{t("work.dialog.scopeLabel")}</strong>
      </div>
      <fieldset className="cal-seg cal-seg--small" aria-label={t("work.dialog.scopeLabel")}>
        <button
          type="button"
          aria-pressed={scope === "single"}
          className={scope === "single" ? "is-active" : ""}
          disabled={busy}
          onClick={() => onScopeChange("single")}
        >
          {t("work.dialog.scopeSingle")}
        </button>
        <button
          type="button"
          aria-pressed={scope === "future"}
          className={scope === "future" ? "is-active" : ""}
          disabled={busy}
          onClick={() => onScopeChange("future")}
        >
          {t("work.dialog.scopeFuture")}
        </button>
      </fieldset>
      {scope === "future" && <p className="form-hint">{t("work.dialog.scopeFutureHint")}</p>}
      <button
        className="btn btn--danger btn--small series-scope__stop"
        type="button"
        disabled={busy}
        onClick={onStop}
      >
        <Icon name="x" /> {t("work.series.stop")}
      </button>
    </div>
  );
}
