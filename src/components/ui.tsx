import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cx } from '../lib/cx';
import { backClose } from '../lib/back-close';

/* ---------------------------------- Bouton --------------------------------- */

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'amber';
type Size = 'sm' | 'md' | 'lg';

const variantClasses: Record<Variant, string> = {
  primary:
    'tone-solid bg-brand-800 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] hover:bg-brand-900 active:bg-brand-950',
  secondary: 'bg-slate-100 text-slate-800 hover:bg-slate-200 active:bg-slate-300',
  outline:
    'border border-slate-300 bg-surface text-slate-700 hover:border-slate-400 hover:bg-slate-50 active:bg-slate-100',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200',
  danger: 'tone-solid bg-red-700 text-white hover:bg-red-800 active:bg-red-900',
  amber: 'tone-solid bg-clay-600 text-white hover:bg-clay-700 active:bg-clay-800',
};

const sizeClasses: Record<Size, string> = {
  sm: 'h-8 px-2.5 text-[12px] gap-1.5 rounded-[4px]',
  md: 'h-9 px-3.5 text-[13px] gap-1.5 rounded-[4px]',
  lg: 'h-10 px-4 text-[13.5px] gap-2 rounded-[4px]',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
}) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex select-none items-center justify-center font-semibold tracking-[0.005em] transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35 focus-visible:ring-offset-2 focus-visible:ring-offset-paper',
        'disabled:pointer-events-none disabled:opacity-45',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  );
}

/* --------------------------------- Champs ---------------------------------- */

export const inputCls =
  'w-full rounded-[4px] border border-slate-300 bg-surface px-3 py-2 text-[13.5px] text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:border-brand-500 focus:ring-[3px] focus:ring-brand-500/12 disabled:bg-slate-50 disabled:text-slate-500';

export const selectCls = cx(inputCls, 'appearance-none pr-8');

export const textareaCls = cx(inputCls, 'min-h-[80px] resize-y');

export function Field({
  label,
  hint,
  children,
  className,
  htmlFor,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  // Le libellé est relié au premier champ qu'il contient, même quand l'écran n'a pas passé `htmlFor`
  // (lecteurs d'écran, clic sur le libellé qui place le curseur dans le champ).
  const generated = useId();
  const box = useRef<HTMLDivElement>(null);
  const controlId = htmlFor ?? generated;
  useEffect(() => {
    if (htmlFor) return;
    const control = box.current?.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea');
    if (control && !control.id) control.id = generated;
    else if (control?.id && label) box.current?.querySelector('label')?.setAttribute('for', control.id);
  });
  return (
    <div ref={box} className={cx('space-y-1.5', className)}>
      <label
        htmlFor={controlId}
        className="block text-[12px] font-semibold tracking-[0.01em] text-slate-600"
      >
        {label}
      </label>
      {children}
      {hint ? <p className="text-[12px] leading-snug text-slate-500">{hint}</p> : null}
    </div>
  );
}

/* ---------------------------------- Carte ---------------------------------- */

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cx(
        'rounded-[5px] border border-slate-200/90 bg-surface shadow-[0_1px_0_rgba(30,37,45,0.03)]',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5',
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="font-serif text-[17px] font-medium leading-tight text-slate-900">
          {title}
        </h2>
        {subtitle ? (
          <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">{subtitle}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

/* ---------------------------------- Stat ----------------------------------- */

type StatTone = 'brand' | 'emerald' | 'amber' | 'rose' | 'slate';

/** Couleur du chiffre : seules les alertes et les montants dus se distinguent. */
const statValueTones: Record<StatTone, string> = {
  brand: 'text-slate-900',
  emerald: 'text-slate-900',
  amber: 'text-clay-700',
  rose: 'text-red-700',
  slate: 'text-slate-900',
};

/**
 * Bandeau de totaux : une seule feuille ruled, les chiffres séparés par des filets,
 * comme la ligne de totaux d'un registre. À poser sur le conteneur des `Stat`,
 * avec le nombre de colonnes voulu (`grid-cols-2 lg:grid-cols-4`).
 */
export const statBandCls =
  'grid gap-px overflow-hidden rounded-[5px] border border-slate-200 bg-slate-200';

/** Une case du bandeau de totaux. `icon` est accepté pour compatibilité mais n'est plus affiché. */
export function Stat({
  label,
  value,
  hint,
  tone = 'slate',
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: StatTone;
  className?: string;
}) {
  return (
    <div className={cx('bg-surface p-4', className)}>
      <p className="text-[12px] font-medium text-slate-500">{label}</p>
      <p className={cx('figure mt-2 text-[26px] leading-none', statValueTones[tone])}>{value}</p>
      {hint ? <p className="mt-2 text-[12px] leading-relaxed text-slate-500">{hint}</p> : null}
    </div>
  );
}

/* --------------------------------- Badge ----------------------------------- */

type BadgeTone = 'brand' | 'amber' | 'rose' | 'slate' | 'blue' | 'violet';

const badgeTones: Record<BadgeTone, string> = {
  brand: 'border-brand-200/70 bg-brand-50 text-brand-800',
  amber: 'border-clay-200 bg-clay-50 text-clay-800',
  rose: 'border-red-200 bg-red-50 text-red-700',
  slate: 'border-slate-200 bg-slate-100/80 text-slate-600',
  blue: 'border-sky-200 bg-sky-50 text-sky-800',
  violet: 'border-violet-200 bg-violet-50 text-violet-800',
};

export function Badge({
  tone = 'slate',
  children,
  className,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 text-[12px] font-semibold uppercase tracking-[0.055em]',
        badgeTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* --------------------------------- Entête ---------------------------------- */

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-slate-300/80 pb-4">
      <div className="min-w-0">
        <h1 className="text-[27px] font-medium leading-[1.05] text-slate-900 sm:text-[31px]">
          {title}
        </h1>
        {subtitle ? (
          <div className="mt-1.5 flex items-start gap-2">
            <span className="mt-[8px] h-px w-5 shrink-0 bg-clay-500" aria-hidden />
            <p className="text-[12.5px] leading-relaxed text-slate-500">{subtitle}</p>
          </div>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/* --------------------------------- Modale ---------------------------------- */

const widthClasses = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
};

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 'md',
  guardClose = true,
  autoFocusField = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: keyof typeof widthClasses;
  /** Demande confirmation avant de fermer (Échap, fond, croix) si un champ a été modifié. */
  guardClose?: boolean;
  /** Place le curseur dans le premier champ à l’ouverture (sinon sur la fenêtre, sans clavier mobile). */
  autoFocusField?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const dirty = useRef(false);
  const closing = useRef(false);

  // Fermeture « accidentelle » (Échap, clic sur le fond, croix) : si le formulaire a été modifié,
  // on demande confirmation pour ne pas perdre une saisie en cours. Les boutons Annuler/Enregistrer
  // du pied de la fenêtre appellent `onClose` directement.
  const requestClose = useRef(() => undefined as void);
  requestClose.current = () => {
    if (!guardClose || !dirty.current) {
      onClose();
      return;
    }
    if (closing.current) return;
    closing.current = true;
    void import('./Dialog')
      .then(({ confirmDialog }) =>
        confirmDialog({
          title: 'Fermer sans enregistrer ?',
          message: 'Ce que vous avez saisi dans cette fenêtre sera perdu.',
          confirmLabel: 'Fermer',
        }),
      )
      .then((ok) => {
        if (ok) onClose();
      })
      .finally(() => {
        closing.current = false;
      });
  };

  // Le bouton « retour » du téléphone ferme la fenêtre, avec la même protection de la saisie.
  useEffect(() => {
    if (!open) return;
    return backClose().register(() => requestClose.current());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    dirty.current = false;
    const returnTo = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    // Le focus entre dans la fenêtre (premier champ, sinon la fenêtre elle-même)…
    const focusables = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
    const first = autoFocusField
      ? dialog?.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea')
      : null;
    (first ?? dialog)?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      // Seule la fenêtre la plus haute réagit (une confirmation ouverte par-dessus garde la main).
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (dialogs[dialogs.length - 1] !== dialog) return;
      if (event.key === 'Escape') {
        requestClose.current();
        return;
      }
      // … et ne s'en échappe pas avec Tab.
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const head = items[0];
      const tail = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === head || active === dialog)) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && active === tail) {
        event.preventDefault();
        head.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
      // … puis le focus revient à l'élément qui avait ouvert la fenêtre.
      if (returnTo && document.contains(returnTo)) returnTo.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className="absolute inset-0 bg-ink/55 backdrop-blur-[2px] animate-fade-in no-print"
        onClick={() => requestClose.current()}
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        onInput={(event) => {
          // Un champ de recherche ou de filtre n'est pas une saisie à protéger.
          const target = event.target as HTMLInputElement;
          if (target.type !== 'search' && !target.closest('[data-no-guard]')) dirty.current = true;
        }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          'relative z-10 flex outline-none max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[6px] border border-slate-200 bg-surface shadow-[0_24px_60px_-20px_rgba(30,37,45,0.4)] animate-slide-up sm:rounded-[6px]',
          widthClasses[width],
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-3.5">
          <div>
            <h2 className="font-serif text-[19px] font-medium leading-tight text-slate-900">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => requestClose.current()}
            className="-mr-1 -mt-1 grid size-8 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Fermer"
          >
            <X className="size-[18px]" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer ? (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">{footer}</div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------- Segmented -------------------------------- */

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div className={cx('inline-flex max-w-full flex-wrap rounded-[4px] border border-slate-200 bg-slate-100/80 p-0.5', className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cx(
            'rounded-[3px] px-3 py-1.5 text-[12.5px] font-medium whitespace-nowrap transition',
            value === option.value
              ? 'bg-surface text-slate-900 shadow-[0_1px_2px_rgba(30,37,45,0.08)]'
              : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------- EmptyState -------------------------------- */

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[5px] border border-dashed border-slate-300 bg-surface/40 px-6 py-10 text-center">
      <div className="grid size-11 place-items-center rounded-full border border-slate-200 bg-surface text-slate-400">
        {icon}
      </div>
      <p className="mt-3 font-serif text-[17px] font-medium text-slate-800">{title}</p>
      {description ? (
        <p className="mt-1 max-w-xs text-[12px] leading-relaxed text-slate-500">{description}</p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
