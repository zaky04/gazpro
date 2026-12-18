import { cx } from '../lib/cx';
import { useSettings } from '../lib/hooks';
import type { LogoStyle } from '../db/types';

export const LOGO_STYLE_LABELS: Record<LogoStyle, string> = {
  plein: 'Pleine, fond pétrole',
  inverse: 'Inversée, fond papier',
  trait: 'Au trait',
};

/** Bouteille de butane : collerette, vanne, épaules arrondies, bande, base. */
export function LogoGlyph({ style, className }: { style: LogoStyle; className?: string }) {
  if (style === 'inverse') {
    return (
      <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
        <rect width="40" height="40" rx="4" fill="#f1eee7" />
        <rect x="0.5" y="0.5" width="39" height="39" rx="3.5" fill="none" stroke="#16262a" strokeOpacity="0.25" />
        <path d="M14 12.5V8.5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4" fill="none" stroke="#16262a" strokeWidth="1.6" />
        <rect x="18" y="8.4" width="4" height="4" fill="#b9762e" />
        <path d="M12 20c0-4.5 3.5-7.5 8-7.5s8 3 8 7.5v11a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2Z" fill="#16262a" />
        <rect x="12" y="21.5" width="16" height="4" fill="#cd8f43" />
        <rect x="13.5" y="33" width="13" height="2" rx="0.6" fill="#16262a" fillOpacity="0.7" />
      </svg>
    );
  }
  if (style === 'trait') {
    return (
      <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
        <rect width="40" height="40" rx="4" fill="#16262a" />
        <path d="M14 12.5V8.5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4" fill="none" stroke="#f1eee7" strokeWidth="1.4" />
        <rect x="18" y="8.4" width="4" height="4" fill="#cd8f43" />
        <path
          d="M12.8 20c0-4.1 3.2-6.7 7.2-6.7s7.2 2.6 7.2 6.7v11a1.4 1.4 0 0 1-1.4 1.4H14.2a1.4 1.4 0 0 1-1.4-1.4Z"
          fill="none"
          stroke="#f1eee7"
          strokeWidth="1.4"
        />
        <path d="M12.8 22.2h14.4v3.2H12.8Z" fill="#cd8f43" />
        <path d="M14 35h12" stroke="#f1eee7" strokeWidth="1.4" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="4" fill="#16262a" />
      <path d="M14 12.5V8.5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4" fill="none" stroke="#f1eee7" strokeWidth="1.6" />
      <rect x="18" y="8.4" width="4" height="4" fill="#cd8f43" />
      <path d="M12 20c0-4.5 3.5-7.5 8-7.5s8 3 8 7.5v11a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2Z" fill="#f1eee7" />
      <rect x="12" y="21.5" width="16" height="4" fill="#b9762e" />
      <rect x="13.5" y="33" width="13" height="2" rx="0.6" fill="#f1eee7" fillOpacity="0.7" />
    </svg>
  );
}

/** Logo du magasin ; le style suit le réglage (Paramètres), sauf si on en impose un. */
export function LogoMark({ className, style }: { className?: string; style?: LogoStyle }) {
  const settings = useSettings();
  return <LogoGlyph style={style ?? settings.logoStyle} className={className} />;
}

export function LogoFull({
  className,
  name = 'GazPro',
  subtitle = 'Gestion de dépôt',
  tone = 'dark',
}: {
  className?: string;
  name?: string;
  subtitle?: string;
  tone?: 'dark' | 'light';
}) {
  const light = tone === 'light';
  return (
    <div className={`flex min-w-0 items-center gap-2.5 ${className ?? ''}`}>
      <LogoMark className="size-8 shrink-0" />
      <div className="min-w-0 leading-tight">
        <p
          className={cx(
            'truncate font-serif text-[18px] font-medium leading-none tracking-[-0.01em]',
            light ? 'text-paper' : 'text-slate-900',
          )}
        >
          {name}
        </p>
        <p
          className={cx(
            'mt-1 truncate text-[9.5px] font-semibold uppercase tracking-[0.16em]',
            light ? 'text-white/45' : 'text-slate-500',
          )}
        >
          {subtitle}
        </p>
      </div>
    </div>
  );
}
