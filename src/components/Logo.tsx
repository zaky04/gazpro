import { cx } from '../lib/cx';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="4" fill="#16262a" />
      <rect
        x="0.5"
        y="0.5"
        width="39"
        height="39"
        rx="3.5"
        fill="none"
        stroke="#f1eee7"
        strokeOpacity="0.2"
      />
      <rect x="17.5" y="6.5" width="7" height="3" rx="0.8" fill="#cd8f43" />
      <rect x="19" y="9.5" width="4" height="3" rx="0.5" fill="#eacda1" />
      <path
        d="M15.5 13.5h11a3.5 3.5 0 0 1 3.5 3.5v13a3.5 3.5 0 0 1-3.5 3.5h-11A3.5 3.5 0 0 1 12 30v-13a3.5 3.5 0 0 1 3.5-3.5Z"
        fill="#f1eee7"
      />
      <path
        d="M21.4 18.4c.9 1.6 2.6 2.6 2.6 4.7a3.4 3.4 0 0 1-6.8 0c0-1.2.6-2.3 1.5-3.3.2.7.5 1.2 1.1 1.5.1-1.1.6-2.1 1.6-2.9Z"
        fill="#9e5e24"
      />
    </svg>
  );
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
