import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  LOCALE_STORAGE_KEY,
  normalizeLocale,
  SUPPORTED_LOCALES,
  type SupportedLocale,
} from "@pdca/shared";
import dayjs from "dayjs";
import "dayjs/locale/zh-cn";
import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import ICU from "i18next-icu";
import { initReactI18next } from "react-i18next";
import enAdmin from "./locales/en/admin.json";
import enAuth from "./locales/en/auth.json";
import enCommon from "./locales/en/common.json";
import enErrors from "./locales/en/errors.json";
import enObjectives from "./locales/en/objectives.json";
import enShell from "./locales/en/shell.json";
import enToday from "./locales/en/today.json";
import enWeekly from "./locales/en/weekly.json";
import enWork from "./locales/en/work.json";
import zhAdmin from "./locales/zh-CN/admin.json";
import zhAuth from "./locales/zh-CN/auth.json";
import zhCommon from "./locales/zh-CN/common.json";
import zhErrors from "./locales/zh-CN/errors.json";
import zhObjectives from "./locales/zh-CN/objectives.json";
import zhShell from "./locales/zh-CN/shell.json";
import zhToday from "./locales/zh-CN/today.json";
import zhWeekly from "./locales/zh-CN/weekly.json";
import zhWork from "./locales/zh-CN/work.json";

const en = {
  ...enCommon,
  ...enShell,
  ...enAuth,
  ...enErrors,
  ...enToday,
  ...enObjectives,
  ...enWork,
  ...enWeekly,
  ...enAdmin,
};
const zhCN = {
  ...zhCommon,
  ...zhShell,
  ...zhAuth,
  ...zhErrors,
  ...zhToday,
  ...zhObjectives,
  ...zhWork,
  ...zhWeekly,
  ...zhAdmin,
};

export const DEFAULT_FALLBACK_LOCALE = DEFAULT_LOCALE;

function syncDocumentLanguage(locale: string): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = locale;
  document.documentElement.dir = i18n.dir(locale);
  dayjs.locale(locale === "zh-CN" ? "zh-cn" : "en");
}

/** Read a language the user explicitly chose, not a value inferred from the browser. */
export function storedLocale(): SupportedLocale | null {
  if (typeof window === "undefined") return null;
  const value = window.localStorage.getItem(LOCALE_STORAGE_KEY);
  return isSupportedLocale(value) ? value : null;
}

/** True only when the browser languages already map to a supported locale. */
export function browserLocale(): SupportedLocale | null {
  if (typeof navigator === "undefined") return null;
  for (const value of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const match = normalizeLocale(value);
    if (match) return match;
  }
  return null;
}

void i18n
  .use(LanguageDetector)
  .use(ICU)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      "zh-CN": { translation: zhCN },
    },
    supportedLngs: [...SUPPORTED_LOCALES],
    fallbackLng: DEFAULT_LOCALE,
    fallbackNS: false,
    ns: ["translation"],
    defaultNS: "translation",
    keySeparator: false,
    nsSeparator: false,
    returnNull: false,
    initAsync: false,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
    detection: {
      order: ["localStorage", "navigator"],
      lookupLocalStorage: LOCALE_STORAGE_KEY,
      caches: [],
      convertDetectedLanguage: (language) => normalizeLocale(language) ?? DEFAULT_LOCALE,
    },
  });

i18n.on("languageChanged", (language) => syncDocumentLanguage(language));
syncDocumentLanguage(i18n.resolvedLanguage ?? i18n.language ?? DEFAULT_LOCALE);

/** Change the interface language. `persist` is false when syncing an explicit account preference. */
export async function changeAppLocale(
  locale: SupportedLocale,
  options: { persist?: boolean } = {},
): Promise<void> {
  await i18n.changeLanguage(locale);
  if (options.persist !== false && typeof window !== "undefined") {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  }
}

/** Apply the instance default only when neither a saved preference nor browser language decides. */
export async function applyInstanceDefaultLocale(value: unknown): Promise<void> {
  if (storedLocale() || browserLocale() || !isSupportedLocale(value)) return;
  await changeAppLocale(value, { persist: false });
}

export default i18n;
