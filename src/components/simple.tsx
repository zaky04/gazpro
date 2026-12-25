/** Éléments du mode simple : gros boutons, gros chiffres, billets et lecture à voix haute. */
import { useEffect } from 'react';
import { Delete, Minus, Plus, Volume2 } from 'lucide-react';
import { useSettings } from '../lib/hooks';
import { speak, type Spoken } from '../lib/speech';
import { changeFor, parseDenominations } from '../lib/cash';
import { formatMoney, formatNumber } from '../lib/format';
import { cx } from '../lib/cx';

/** Lit `text` à l'apparition (et à chaque changement) si la voix est activée. */
export function useSpoken(message: Spoken | null): void {
  const { voiceEnabled } = useSettings();
  // Comparé par contenu : un objet identique recréé au rendu ne doit pas être redit.
  const key = message ? JSON.stringify(message) : null;
  useEffect(() => {
    if (voiceEnabled && key) speak(JSON.parse(key) as Spoken);
  }, [voiceEnabled, key]);
}

export function SpeakButton({ text, className }: { text: Spoken; className?: string }) {
  const { voiceEnabled } = useSettings();
  if (!voiceEnabled) return null;
  return (
    <button
      type="button"
      onClick={() => speak(text)}
      className={cx(
        'grid size-12 shrink-0 place-items-center rounded-full border-2 border-brand-700 text-brand-800',
        className,
      )}
      aria-label="Écouter"
    >
      <Volume2 className="size-6" />
    </button>
  );
}

/** Ligne « − nombre + » avec de grandes cibles. */
export function Stepper({
  value,
  onChange,
  max,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  max?: number;
  label: string;
}) {
  const clamp = (next: number) => Math.max(0, max === undefined ? next : Math.min(max, next));
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button
        type="button"
        onClick={() => onChange(clamp(value - 1))}
        disabled={value <= 0}
        className="grid size-12 place-items-center rounded-md border-2 border-slate-300 bg-surface disabled:opacity-30"
        aria-label={`Moins : ${label}`}
      >
        <Minus className="size-6" />
      </button>
      <input
        className="h-12 w-16 rounded-md border-2 border-slate-300 bg-surface text-center text-[22px] font-bold tabular-nums"
        inputMode="numeric"
        aria-label={label}
        value={value === 0 ? '' : value}
        placeholder="0"
        onChange={(event) => onChange(clamp(Number.parseInt(event.target.value.replace(/\D/g, ''), 10) || 0))}
      />
      <button
        type="button"
        onClick={() => onChange(clamp(value + 1))}
        disabled={max !== undefined && value >= max}
        className="grid size-12 place-items-center rounded-md border-2 border-brand-700 tone-solid bg-brand-700 text-white disabled:opacity-30"
        aria-label={`Plus : ${label}`}
      >
        <Plus className="size-6" />
      </button>
    </div>
  );
}

/**
 * Argent reçu, billet par billet. Chaque bouton ajoute un billet ; le résultat (monnaie à rendre,
 * ce qui manque ou ce qui reste dû) s'affiche en très gros.
 */
export function CashTender({
  due,
  received,
  onChange,
  partial = false,
}: {
  due: number;
  received: number;
  onChange: (value: number) => void;
  /** Règlement de dette : donner moins que la somme est permis. */
  partial?: boolean;
}) {
  const { cashDenominations } = useSettings();
  // Les petites pièces ne servent qu'au comptage de caisse.
  const notes = parseDenominations(cashDenominations)
    .filter((value) => value >= 100)
    .reverse();
  const change = changeFor(received, due);
  const short = change < 0;
  const message =
    received === 0
      ? null
      : short
        ? `${partial ? 'Il restera à payer' : 'Il manque'} ${formatMoney(-change)}`
        : `Monnaie à rendre : ${formatMoney(change)}`;

  return (
    <div className="space-y-2">
      <p className="text-[14px] font-semibold text-slate-700">Argent reçu</p>
      <div className="grid grid-cols-3 gap-2">
        {notes.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => onChange(received + value)}
            className="h-12 rounded-md border-2 border-brand-700 bg-brand-50 text-[17px] font-bold tabular-nums text-brand-900 active:bg-brand-100"
          >
            {formatNumber(value)}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange(due)}
          className="h-12 rounded-md border-2 border-clay-500 bg-clay-50 text-[14px] font-bold text-clay-800"
        >
          Compte juste
        </button>
        <button
          type="button"
          onClick={() => onChange(0)}
          disabled={received === 0}
          className="flex h-12 items-center justify-center gap-1.5 rounded-md border-2 border-slate-300 text-[14px] font-bold text-slate-700 disabled:opacity-30"
        >
          <Delete className="size-5" /> Effacer
        </button>
      </div>
      {message ? (
        <div
          role="status"
          className={cx(
            'rounded-md border-2 px-3 py-2 text-center',
            !short
              ? 'border-brand-700 bg-brand-50 text-brand-900'
              : partial
                ? 'border-clay-500 bg-clay-50 text-clay-800'
                : 'border-red-600 bg-red-50 text-red-700',
          )}
        >
          <p className="text-[13px] font-semibold">Reçu : {formatMoney(received)}</p>
          <p className="figure text-[26px] font-bold leading-tight">{message}</p>
        </div>
      ) : null}
    </div>
  );
}
