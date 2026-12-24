import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { translations, type Locale, type TranslationKey } from './translations';

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey) => string;
  formatCurrency: (val: number) => string;
  formatDate: (iso: string | null) => string;
  formatPercent: (val: number, decimals?: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    try {
      const saved = localStorage.getItem('loterias_locale');
      return saved === 'en' ? 'en' : 'pt-BR';
    } catch {
      return 'pt-BR';
    }
  });

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem('loterias_locale', next);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo<I18nContextValue>(() => {
    const currencyFmt = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'BRL',
      maximumFractionDigits: 2,
    });
    const dict = translations[locale];
    return {
      locale,
      setLocale,
      t: (key) => dict[key] ?? key,
      formatCurrency: (val) => currencyFmt.format(val || 0),
      formatDate: (iso) => {
        if (!iso) return '—';
        const parts = iso.split('-');
        if (parts.length !== 3) return iso;
        return locale === 'pt-BR'
          ? `${parts[2]}/${parts[1]}/${parts[0]}`
          : `${parts[0]}-${parts[1]}-${parts[2]}`;
      },
      formatPercent: (val, decimals = 1) => `${(val * 100).toFixed(decimals)}%`,
    };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside I18nProvider');
  }
  return ctx;
}
