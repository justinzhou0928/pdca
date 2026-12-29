import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { SupportedLocale } from "@pdca/shared";
import { changeAppLocale } from "../i18n";
import { useOptionalAuth } from "../lib/auth";

/** Compact language picker used by auth screens and the workspace chrome. */
export function LanguageSwitcher({ className = "" }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const auth = useOptionalAuth();
  const [error, setError] = useState<string | null>(null);
  const current: SupportedLocale = i18n.resolvedLanguage === "zh-CN" ? "zh-CN" : "en";

  async function choose(next: SupportedLocale): Promise<void> {
    setError(null);
    const message = auth
      ? await auth.changeLocale(next)
      : await changeAppLocale(next).then(() => null);
    if (message) setError(message);
  }

  return (
    <label className={`language-switch ${className}`.trim()}>
      <span className="sr-only">{t("language.label")}</span>
      <select
        aria-label={t("language.label")}
        value={current}
        onChange={(event) => void choose(event.target.value as SupportedLocale)}
      >
        <option value="zh-CN">{t("language.zhCN")}</option>
        <option value="en">{t("language.en")}</option>
      </select>
      {error && (
        <span className="language-switch__error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}
