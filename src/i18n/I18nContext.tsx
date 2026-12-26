import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AVAILABLE_LOCALES, DEFAULT_LOCALE, TRANSLATIONS } from './translations';
import type { LocaleCode, LocaleMeta, TranslationKey } from './types';

const LOCALE_STORAGE_KEY = 'songuess_locale_v1';

function isValidLocale(code: string | null | undefined): code is LocaleCode {
  return AVAILABLE_LOCALES.some((l) => l.code === code);
}

function detectInitialLocale(): LocaleCode {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isValidLocale(saved)) return saved;
  } catch {
    // ignore storage restrictions
  }
  try {
    const browserLangs = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const lang of browserLangs) {
      const short = (lang || '').slice(0, 2).toLowerCase();
      if (isValidLocale(short)) return short;
    }
  } catch {
    // ignore
  }
  return DEFAULT_LOCALE;
}

interface I18nContextValue {
  locale: LocaleCode;
  localeMeta: LocaleMeta;
  availableLocales: LocaleMeta[];
  setLocale: (next: LocaleCode) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  formatNumber: (value: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<LocaleCode>(() => detectInitialLocale());

  const localeMeta = useMemo(
    () => AVAILABLE_LOCALES.find((l) => l.code === locale) ?? AVAILABLE_LOCALES[0],
    [locale]
  );

  useEffect(() => {
    try {
      document.documentElement.lang = locale;
    } catch {
      // ignore
    }
  }, [locale]);

  const setLocale = useCallback((next: LocaleCode) => {
    if (!isValidLocale(next)) return;
    setLocaleState(next);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>): string => {
      const dict = TRANSLATIONS[locale] ?? TRANSLATIONS[DEFAULT_LOCALE];
      let text = dict[key] ?? TRANSLATIONS[DEFAULT_LOCALE][key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        }
      }
      return text;
    },
    [locale]
  );

  const formatNumber = useCallback(
    (value: number) => value.toLocaleString(localeMeta.bcp47),
    [localeMeta.bcp47]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      localeMeta,
      availableLocales: AVAILABLE_LOCALES,
      setLocale,
      t,
      formatNumber,
    }),
    [locale, localeMeta, setLocale, t, formatNumber]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}
