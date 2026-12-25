import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, dayKey, parseRangeKey, PERIODS, rangeKey, type PeriodKey, type PresetPeriod } from '../lib/dates';
import { inputCls, Segmented } from './ui';

const RANGE = 'range';

/**
 * Choix de période : raccourcis habituels ou une date (ou plage) quelconque, avec des flèches pour
 * passer au jour précédent / suivant et faire le point jour par jour.
 */
export function PeriodPicker({
  value,
  onChange,
  presets = PERIODS.map((item) => item.key),
}: {
  value: PeriodKey;
  onChange: (key: PeriodKey) => void;
  presets?: PresetPeriod[];
}) {
  const custom = parseRangeKey(value);
  const today = dayKey(new Date());
  const options = [
    ...PERIODS.filter((item) => presets.includes(item.key)).map((item) => ({ value: item.key as string, label: item.label })),
    { value: RANGE, label: 'Date…' },
  ];

  function shift(direction: -1 | 1) {
    if (!custom) return;
    const from = new Date(`${custom.from}T12:00:00`);
    const to = new Date(`${custom.to}T12:00:00`);
    const span = Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1;
    onChange(rangeKey(dayKey(addDays(from, direction * span)), dayKey(addDays(to, direction * span))));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        value={custom ? RANGE : value}
        onChange={(next) => onChange(next === RANGE ? rangeKey(today, today) : (next as PeriodKey))}
        options={options}
      />
      {custom ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-slate-500">
          <button
            type="button"
            aria-label="Période précédente"
            onClick={() => shift(-1)}
            className="grid size-8 place-items-center rounded-md border border-slate-300 bg-surface text-slate-600 hover:bg-slate-50"
          >
            <ChevronLeft className="size-4" />
          </button>
          <input
            type="date"
            className={`${inputCls} !w-auto !py-1.5`}
            value={custom.from}
            max={today}
            onChange={(event) => event.target.value && onChange(rangeKey(event.target.value, custom.to))}
          />
          <span>au</span>
          <input
            type="date"
            className={`${inputCls} !w-auto !py-1.5`}
            value={custom.to}
            max={today}
            onChange={(event) => event.target.value && onChange(rangeKey(custom.from, event.target.value))}
          />
          <button
            type="button"
            aria-label="Période suivante"
            onClick={() => shift(1)}
            disabled={custom.to >= today}
            className="grid size-8 place-items-center rounded-md border border-slate-300 bg-surface text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronRight className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => onChange(rangeKey(today, today))}
            className="ml-1 text-[12px] font-semibold text-brand-700 underline-offset-2 hover:underline"
          >
            Aujourd’hui
          </button>
        </div>
      ) : null}
    </div>
  );
}
