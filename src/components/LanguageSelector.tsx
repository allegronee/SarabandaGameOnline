import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';

interface LanguageSelectorProps {
  /** 'down' for top navbar, 'up' for footer */
  direction?: 'down' | 'up';
  compact?: boolean;
}

export function LanguageSelector({ direction = 'down', compact = false }: LanguageSelectorProps) {
  const { locale, localeMeta, availableLocales, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('common.language')}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/6 hover:bg-white/12 text-white/90 font-bold cursor-pointer transition ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'
        }`}
      >
        <Globe className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
        <span className="leading-none">{localeMeta.flag}</span>
        <span className="uppercase tracking-wider">{localeMeta.code}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-white/55 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={t('common.language')}
          className={`animate-pop-in absolute right-0 z-50 w-52 rounded-2xl border border-white/15 bg-[#100a2c]/95 backdrop-blur-xl shadow-2xl p-1.5 space-y-0.5 ${
            direction === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          {availableLocales.map((item) => {
            const active = item.code === locale;
            return (
              <button
                key={item.code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  setLocale(item.code);
                  setOpen(false);
                }}
                className={`w-full rounded-xl px-2.5 py-2 text-left flex items-center justify-between gap-2 text-xs font-bold cursor-pointer transition ${
                  active
                    ? 'bg-fuchsia-600/30 border border-fuchsia-400/45 text-white'
                    : 'text-white/75 hover:bg-white/10 hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="text-sm leading-none">{item.flag}</span>
                  <span className="truncate">{item.nativeName}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {item.status === 'beta' && (
                    <span className="rounded bg-cyan-500/20 border border-cyan-400/35 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-cyan-200">
                      Beta
                    </span>
                  )}
                  {active && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                </span>
              </button>
            );
          })}
          <div className="px-2.5 pt-1.5 pb-1 border-t border-white/10 text-[10px] text-white/45 text-center">
            {t('common.languageRolloutNote')}
          </div>
        </div>
      )}
    </div>
  );
}
